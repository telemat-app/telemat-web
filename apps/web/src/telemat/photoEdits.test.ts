/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import { describe, expect, it } from "vitest";

import {
    cropHandleAt,
    dragCrop,
    hasEdits,
    mirror,
    noEdits,
    toOriginal,
    toShown,
    type Turn,
    turnLeft,
    WHOLE,
} from "./photoEdits";

const turns: Turn[] = [0, 1, 2, 3].flatMap((quarters) => [false, true].map((isMirrored) => ({ quarters, isMirrored })));
const place = { x: 0.2, y: 0.7 };

describe("photoEdits", () => {
    it("finds a place of the turned photo on the photo as it came", () => {
        for (const turn of turns) {
            const back = toOriginal(turn, toShown(turn, place));
            expect(back.x).toBeCloseTo(place.x);
            expect(back.y).toBeCloseTo(place.y);
        }
    });

    it("turns to the left for who looks at it, mirrored or not", () => {
        for (const turn of turns) {
            const before = toShown(turn, place);
            const after = toShown(turnLeft({ ...noEdits(), turn }).turn, place);
            expect(after.x).toBeCloseTo(before.y);
            expect(after.y).toBeCloseTo(1 - before.x);
        }
    });

    it("keeps the same part of the photo when it's turned and mirrored", () => {
        const crop = { left: 0.1, top: 0.2, right: 0.5, bottom: 0.9 };
        const turned = turnLeft({ ...noEdits(), crop });
        const corner = toShown(turned.turn, { x: crop.left, y: crop.top });
        expect([turned.crop.left, turned.crop.bottom]).toEqual([expect.closeTo(corner.x), expect.closeTo(corner.y)]);
        expect(mirror({ ...noEdits(), crop }).crop).toEqual({ left: 0.5, top: 0.2, right: 0.9, bottom: 0.9 });
    });

    it("is back where it was after four turns or two mirrorings", () => {
        const four = turnLeft(turnLeft(turnLeft(turnLeft(noEdits()))));
        expect(hasEdits(four)).toBe(false);
        expect(hasEdits(mirror(mirror(noEdits())))).toBe(false);
        expect(hasEdits(mirror(noEdits()))).toBe(true);
    });

    it("crops by corners and edges, and moves what's kept", () => {
        const reach = { x: 0.05, y: 0.05 };
        expect(cropHandleAt(WHOLE, { x: 0.01, y: 0.02 }, reach)).toEqual({ x: -1, y: -1 });
        expect(cropHandleAt(WHOLE, { x: 0.99, y: 0.5 }, reach)).toEqual({ x: 1, y: 0 });
        const smaller = dragCrop(WHOLE, { x: -1, y: -1 }, 0.3, 0.2);
        expect(smaller).toEqual({ left: 0.3, top: 0.2, right: 1, bottom: 1 });
        const moved = dragCrop(smaller, { x: 0, y: 0 }, -0.5, 0);
        expect([moved.left, moved.right]).toEqual([0, expect.closeTo(0.7)]);
        expect([moved.top, moved.bottom]).toEqual([expect.closeTo(0.2), expect.closeTo(1)]);
        // Something of it stays.
        expect(dragCrop(WHOLE, { x: -1, y: 0 }, 5, 0).left).toBeLessThan(1);
    });
});
