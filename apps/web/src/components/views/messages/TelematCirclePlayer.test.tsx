/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "test-utils-rtl";

import { TelematCirclePlayer } from "./TelematCirclePlayer";

function renderCircle(): { video: HTMLVideoElement; size: () => string } {
    const { container } = render(
        <TelematCirclePlayer>
            <video />
        </TelematCirclePlayer>,
    );
    const video = container.querySelector("video")!;
    video.pause = vi.fn();
    const circle = container.querySelector<HTMLElement>(".mx_TelematCirclePlayer")!;
    return { video, size: () => circle.style.getPropertyValue("--telemat-circle-size") };
}

describe("TelematCirclePlayer", () => {
    it("is larger from when it's played until its end", () => {
        const { video, size } = renderCircle();
        expect(size()).toBe("");
        fireEvent.play(video);
        expect(size()).not.toBe("");
        fireEvent.pause(video);
        expect(size()).not.toBe("");
        fireEvent.ended(video);
        expect(size()).toBe("");
    });

    it("plays one at a time", () => {
        const first = renderCircle();
        const second = renderCircle();
        fireEvent.play(first.video);
        fireEvent.play(second.video);
        expect(first.video.pause).toHaveBeenCalled();
        expect(first.size()).toBe("");
        expect(second.size()).not.toBe("");
    });

    it("goes through the video when the ring is dragged, and plays on", () => {
        const { video } = renderCircle();
        Object.defineProperty(video, "duration", { value: 10 });
        Object.defineProperty(video, "paused", { value: false });
        video.play = vi.fn(async () => {});
        fireEvent.play(video);
        fireEvent.loadedMetadata(video);
        const ring = video.parentElement!.querySelector("button")!;
        ring.setPointerCapture = vi.fn();
        ring.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;

        fireEvent.pointerDown(ring, { clientX: 100, clientY: 50, pointerId: 1 });
        expect(video.currentTime).toBeCloseTo(2.5);
        fireEvent.pointerMove(ring, { clientX: 50, clientY: 100, pointerId: 1 });
        expect(video.currentTime).toBeCloseTo(5);
        fireEvent.pointerUp(ring, { pointerId: 1 });
        fireEvent.click(ring);
        expect(video.play).toHaveBeenCalledTimes(1);

        // In the middle it's a tap.
        vi.mocked(video.pause).mockClear();
        fireEvent.pointerDown(ring, { clientX: 50, clientY: 50, pointerId: 1 });
        fireEvent.click(ring);
        expect(video.pause).toHaveBeenCalledTimes(1);
    });
});
