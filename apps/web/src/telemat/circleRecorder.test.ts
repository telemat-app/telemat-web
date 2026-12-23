// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { centerSquare, circleMimeType } from "./circleRecorder";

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
