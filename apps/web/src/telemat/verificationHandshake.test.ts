/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { ClientEvent, type MatrixClient, TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ToastStore from "../stores/ToastStore";
import { verificationHandshake } from "./verificationHandshake";

const ME = "@me:hs";

describe("verificationHandshake", () => {
    let sent: { devices: string[]; content: Record<string, string> }[];
    let client: TypedEventEmitter<any, any>;
    let hidden = false;

    const receive = (action: string, transactionId: string, sender = ME): void => {
        client.emit(ClientEvent.ReceivedToDeviceMessage, {
            message: {
                type: "org.interferolog.verification",
                content: { action, transaction_id: transactionId, device_id: "PHONE", device_name: "Pixel" },
            },
            encryptionInfo: { sender },
        });
    };
    const actions = (): string[] => sent.map(({ content }) => `${content.action} ${content.transaction_id}`);

    beforeEach(() => {
        vi.useFakeTimers();
        hidden = false;
        vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
        sent = [];
        const names = new Map([
            ["WEB", { displayName: "Chrome" }],
            ["PHONE", { displayName: "Pixel" }],
            ["TABLET", { displayName: "Tab" }],
        ]);
        client = Object.assign(new TypedEventEmitter<any, any>(), {
            getUserId: () => ME,
            getSafeUserId: () => ME,
            getDeviceId: () => "WEB",
            queueToDevice: vi.fn(),
            getCrypto: () => ({
                getUserDeviceInfo: async () => new Map([[ME, names]]),
                encryptToDeviceMessages: async (
                    _type: string,
                    devices: { deviceId: string }[],
                    content: Record<string, string>,
                ) => sent.push({ devices: devices.map((d) => d.deviceId), content }),
            }),
        });
        verificationHandshake.start(client as unknown as MatrixClient);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("answers that a request is displayed", async () => {
        verificationHandshake.onShown("a1");
        await vi.advanceTimersByTimeAsync(0);
        expect(sent).toEqual([
            {
                devices: ["PHONE", "TABLET"],
                content: { action: "shown", transaction_id: "a1", device_id: "WEB", device_name: "Chrome" },
            },
        ]);
        receive("check", "a1");
        await vi.advanceTimersByTimeAsync(0);
        expect(actions()).toEqual(["shown a1", "shown a1"]);
        expect(sent[1].devices).toEqual(["PHONE"]);
    });

    it("answers that a request is missing, but only once the page is visible", async () => {
        hidden = true;
        receive("check", "b1");
        await vi.advanceTimersByTimeAsync(60_000);
        expect(sent).toEqual([]);
        hidden = false;
        document.dispatchEvent(new Event("visibilitychange"));
        await vi.advanceTimersByTimeAsync(4000);
        expect(sent).toEqual([]);
        await vi.advanceTimersByTimeAsync(2000);
        expect(actions()).toEqual(["missing b1"]);
    });

    it("doesn't say that a request waiting behind another toast is missing", async () => {
        vi.spyOn(ToastStore.sharedInstance(), "hasToast").mockImplementation((key) => key === "verifreq_e1");
        receive("check", "e1");
        await vi.advanceTimersByTimeAsync(6000);
        expect(sent).toEqual([]);
        verificationHandshake.onShown("e1");
        await vi.advanceTimersByTimeAsync(0);
        expect(actions()).toEqual(["shown e1"]);
    });

    it("only answers for the last request of a device, and never to somebody else", async () => {
        receive("check", "c1", "@other:hs");
        receive("check", "c2");
        receive("check", "c3");
        await vi.advanceTimersByTimeAsync(6000);
        expect(actions()).toEqual(["missing c3"]);
    });

    it("follows a request until it's displayed", async () => {
        const onStatus = vi.fn();
        const onMissing = vi.fn();
        const stop = verificationHandshake.watch("d1", "PHONE", onStatus, onMissing);
        await vi.advanceTimersByTimeAsync(16_000);
        expect(actions()).toEqual(["check d1", "check d1"]);
        expect(sent[0].devices).toEqual(["PHONE"]);
        receive("missing", "d1");
        expect(onMissing).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(5000);
        expect(onStatus).toHaveBeenLastCalledWith({ shownOn: [], noAnswer: true });
        receive("shown", "d1");
        expect(onStatus).toHaveBeenLastCalledWith({ shownOn: ["Pixel"], noAnswer: false });
        receive("missing", "d1");
        expect(onMissing).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(600_000);
        expect(sent).toHaveLength(2);
        stop();
    });
});
