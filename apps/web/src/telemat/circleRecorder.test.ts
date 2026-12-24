// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import { centerSquare, circleMimeType, mayAskFor, openBoth } from "./circleRecorder";

describe("circleRecorder", () => {
    it("cuts the middle square of the camera's picture", () => {
        expect(centerSquare(640, 480)).toEqual({ x: 80, y: 0, side: 480 });
        expect(centerSquare(480, 640)).toEqual({ x: 0, y: 80, side: 480 });
    });

    it("records MP4 where the browser can, else WebM", () => {
        expect(circleMimeType(() => true)).toMatch(/^video\/mp4/);
        expect(circleMimeType((type) => type.startsWith("video/webm"))).toMatch(/^video\/webm/);
        expect(circleMimeType(() => false)).toBeUndefined();
    });
});

describe("openBoth", () => {
    const track = (kind: string): any => ({ kind, stop: vi.fn() });
    const stream = (...tracks: any[]): any => ({ getTracks: () => tracks, addTrack: (t: any) => tracks.push(t) });
    const denied = new DOMException("no", "NotAllowedError");

    function mockDevices(getUserMedia: (constraints: MediaStreamConstraints) => Promise<any>): void {
        vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    }
    afterEach(() => vi.unstubAllGlobals());

    it("asks for one after the other when both at once are refused", async () => {
        mockDevices(async ({ video, audio }) => {
            if (video && audio) throw denied;
            return stream(track(video ? "video" : "audio"));
        });
        expect((await openBoth({})).getTracks().map((t) => t.kind)).toEqual(["video", "audio"]);
    });

    it("says which one is missing, and turns the camera off again", async () => {
        const camera = track("video");
        mockDevices(async ({ audio }) => {
            if (audio) throw denied;
            return stream(camera);
        });
        await expect(openBoth({})).rejects.toMatchObject({ device: "microphone", name: "NotAllowedError" });
        expect(camera.stop).toHaveBeenCalled();
    });
});

describe("mayAskFor", () => {
    const mockStates = (states: Record<string, string>): void => {
        vi.stubGlobal("navigator", { permissions: { query: async ({ name }: any) => ({ state: states[name] }) } });
    };
    afterEach(() => vi.unstubAllGlobals());

    it("is false once all are allowed", async () => {
        mockStates({ camera: "granted", microphone: "granted" });
        expect(await mayAskFor("camera", "microphone")).toBe(false);
        mockStates({ camera: "prompt", microphone: "granted" });
        expect(await mayAskFor("camera", "microphone")).toBe(true);
        expect(await mayAskFor("microphone")).toBe(false);
    });

    it("is true where the browser doesn't tell", async () => {
        vi.stubGlobal("navigator", {});
        expect(await mayAskFor("camera")).toBe(true);
    });
});
