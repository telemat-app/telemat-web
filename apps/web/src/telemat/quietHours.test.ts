/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";

import { describeHours, isWithin } from "./quietHours";

// 2027-01-04 is a Monday.
const at = (day: number, hour: number, minute = 0): Date => new Date(2027, 0, 3 + day, hour, minute);

describe("quiet hours", () => {
    const work = { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" };

    it("notifies within the hours of its days", () => {
        expect(isWithin(work, at(1, 9))).toBe(true);
        expect(isWithin(work, at(5, 17, 59))).toBe(true);
        expect(isWithin(work, at(5, 18))).toBe(false);
        expect(isWithin(work, at(1, 8, 59))).toBe(false);
        expect(isWithin(work, at(6, 12))).toBe(false);
        expect(isWithin(work, at(7, 12))).toBe(false);
    });

    it("goes on past midnight into the next day", () => {
        const night = { days: [7], from: "22:00", to: "02:00" };
        expect(isWithin(night, at(7, 23))).toBe(true);
        expect(isWithin(night, at(8, 1))).toBe(true);
        expect(isWithin(night, at(7, 1))).toBe(false);
        expect(isWithin(night, at(8, 23))).toBe(false);
    });

    it("takes the same time twice as the whole day", () => {
        expect(isWithin({ days: [1], from: "00:00", to: "00:00" }, at(1, 13))).toBe(true);
    });

    it("describes them", () => {
        expect(describeHours(work)).toBe("Mon–Fri, 09:00–18:00");
        expect(describeHours({ ...work, days: [6, 7, 1] })).toBe("Mon, Sat, Sun, 09:00–18:00");
        expect(describeHours({ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "00:00" })).toBe("Every day, all day");
        expect(describeHours({ ...work, days: [] })).toBe("Never");
    });
});
