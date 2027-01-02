/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { isOnRing, ringProgress } from "./progressRing";

// The same cases as Telemat for Android's ProgressRingTest.kt.
describe("progressRing", () => {
    it("goes clockwise from the top", () => {
        expect(ringProgress(100, 50, 100, 0.2)).toBeCloseTo(0.25);
        expect(ringProgress(50, 100, 100, 0.4)).toBeCloseTo(0.5);
        expect(ringProgress(0, 50, 100, 0.7)).toBeCloseTo(0.75);
    });

    it("stays at the end or the start when dragged over the top", () => {
        expect(ringProgress(55, 0, 100, 0.98)).toBe(1);
        expect(ringProgress(45, 0, 100, 0.02)).toBe(0);
    });

    it("has the video in the middle and the ring at the edge", () => {
        expect(isOnRing(50, 50, 100)).toBe(false);
        expect(isOnRing(75, 50, 100)).toBe(false);
        expect(isOnRing(95, 50, 100)).toBe(true);
    });
});
