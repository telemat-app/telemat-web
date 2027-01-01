/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { formatStored, nextBirthday, parseBirthday } from "./birthdays";

describe("birthdays", () => {
    it("are stored with the year or without it", () => {
        for (const text of ["1990-05-17", "--12-01", "--02-29"]) expect(formatStored(parseBirthday(text)!)).toBe(text);
        for (const text of ["", "--13-01", "--02-30", "17.5.1990"]) expect(parseBirthday(text)).toBeUndefined();
    });

    it("come every year", () => {
        const now = new Date(2027, 4, 16, 23, 30);
        expect(nextBirthday({ month: 5, day: 17, year: 1990 }, now)).toMatchObject({ inDays: 1, age: 37 });
        expect(nextBirthday({ month: 5, day: 16 }, now)).toMatchObject({ inDays: 0, age: undefined });
        expect(nextBirthday({ month: 5, day: 15 }, now).date).toEqual(new Date(2028, 4, 15));
    });

    it("of 29 February are on the 28th in most years", () => {
        expect(nextBirthday({ month: 2, day: 29 }, new Date(2027, 0, 1)).date).toEqual(new Date(2027, 1, 28));
        expect(nextBirthday({ month: 2, day: 29 }, new Date(2028, 0, 1)).date).toEqual(new Date(2028, 1, 29));
    });
});
