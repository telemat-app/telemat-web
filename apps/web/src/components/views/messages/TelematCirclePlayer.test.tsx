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
});
