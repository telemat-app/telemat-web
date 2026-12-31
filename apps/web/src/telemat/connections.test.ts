/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";

import { connections } from "./connections";
import { getLogins } from "./bridgeLogin";

vi.mock("./bridgeLogin", () => ({ NETWORKS: [{ bridge: "whatsapp", name: "WhatsApp" }], getLogins: vi.fn() }));

const answer = (...states: string[]): void => {
    const logins = states.map((state_event, i) => ({ id: `${i}`, name: `+42${i}`, state: { state_event } }));
    vi.mocked(getLogins).mockResolvedValue(logins as never);
};

describe("connections", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("tells at once when an account was signed out", async () => {
        answer("BAD_CREDENTIALS");
        await connections.check();
        expect(connections.disconnected).toEqual([{ bridge: "whatsapp", name: "WhatsApp", isSignedOut: true }]);
    });

    it("tells about trouble only when it lasts", async () => {
        answer("CONNECTED", "TRANSIENT_DISCONNECT");
        await connections.check();
        expect(connections.disconnected).toEqual([]);
        vi.advanceTimersByTime(11 * 60 * 1000);
        await connections.check();
        expect(connections.disconnected).toEqual([
            { bridge: "whatsapp", name: "WhatsApp (+421)", isSignedOut: false },
        ]);
        answer("CONNECTED", "CONNECTED");
        await connections.check();
        expect(connections.disconnected).toEqual([]);
    });

    it("says nothing when the bridge can't be asked", async () => {
        vi.mocked(getLogins).mockRejectedValue(new Error("offline"));
        await connections.check();
        expect(connections.disconnected).toEqual([]);
    });
});
