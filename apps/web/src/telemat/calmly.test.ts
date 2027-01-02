/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";

import { calmly } from "./calmly";

describe("calmly", () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }));
    afterEach(() => void vi.useRealTimers());

    const taking = (ms: number): Mock<() => void> => vi.fn(() => void vi.advanceTimersByTime(ms));

    it("does quick work each time", () => {
        const work = taking(1);
        const calm = calmly(work);
        for (let i = 0; i < 5; i++) calm();
        expect(work).toHaveBeenCalledTimes(5);
    });

    it("does slow work at once, then for all the changes since together, a tenth of the time", () => {
        const work = taking(50);
        const calm = calmly(work);
        for (let i = 0; i < 5; i++) calm();
        expect(work).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(499);
        expect(work).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(work).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(5000);
        expect(work).toHaveBeenCalledTimes(2);
    });

    it("does it at once when it has to be settled, and not when it's cancelled", () => {
        const work = taking(50);
        const calm = calmly(work);
        calm.settle();
        expect(work).not.toHaveBeenCalled();
        calm();
        calm();
        calm.settle();
        expect(work).toHaveBeenCalledTimes(2);
        calm();
        calm.cancel();
        vi.advanceTimersByTime(5000);
        expect(work).toHaveBeenCalledTimes(2);
    });
});
