/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { calmAt, describeUntil, focusOptions, lastDigest } from "./calm";

const at = (time: string, day = 10): Date => new Date(`2027-09-${String(day).padStart(2, "0")}T${time}:00`);

describe("calm", () => {
    it("is off until it's wanted", () => {
        expect(calmAt(undefined, at("23:00"))).toEqual({
            isEvening: false,
            isFocused: false,
            focusUntil: undefined,
            dots: false,
            hidePreviews: false,
        });
    });

    it("has the evening over midnight, with dots", () => {
        const settings = { evening: { from: "21:00", to: "07:00" } };
        for (const time of ["21:00", "23:59", "00:00", "06:59"])
            expect(calmAt(settings, at(time))).toMatchObject({ isEvening: true, dots: true });
        for (const time of ["07:00", "20:59"])
            expect(calmAt(settings, at(time))).toMatchObject({ isEvening: false, dots: false });
    });

    it("focuses until its time, or until it's ended", () => {
        const until = at("18:00").getTime();
        expect(calmAt({ focus: { on: true, until } }, at("17:59")).isFocused).toBe(true);
        expect(calmAt({ focus: { on: true, until } }, at("18:00")).isFocused).toBe(false);
        expect(calmAt({ focus: { on: true } }, at("18:00")).isFocused).toBe(true);
        expect(calmAt({ focus: { on: false } }, at("18:00")).isFocused).toBe(false);
        expect(describeUntil(until, at("10:00"))).toBe("until 18:00");
        expect(describeUntil(at("08:00", 11).getTime(), at("10:00"))).toBe("until 08:00 tomorrow");
        expect(focusOptions(at("10:00")).map(({ label }) => label)).toContain("Until 18:00");
        expect(focusOptions(at("20:00")).map(({ label }) => label)).not.toContain("Until 18:00");
        // Before dawn, tomorrow is the morning to come.
        expect(focusOptions(at("01:00")).find(({ label }) => label === "Until tomorrow")?.until).toBe(
            at("08:00").getTime(),
        );
    });

    it("knows when groups last notified", () => {
        const times = ["09:00", "15:00", "21:00"];
        expect(lastDigest(times, at("15:00"))).toEqual(at("15:00"));
        expect(lastDigest(times, at("14:59"))).toEqual(at("09:00"));
        expect(lastDigest(times, at("03:00"))).toEqual(at("21:00", 9));
        expect(lastDigest([], at("03:00"))).toBeUndefined();
    });
});
