/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { currentOrnament, easter, holidayOrnament, orthodoxEaster, wallpaperOf } from "./wallpaper";

const on = (iso: string): Date => new Date(`${iso}T12:00:00`);
const date = (day: Date): string => `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;

describe("wallpaper", () => {
    it("knows both Easters", () => {
        expect([2024, 2025, 2026, 2027, 2028].map((year) => date(easter(year)))).toEqual([
            "2024-3-31",
            "2025-4-20",
            "2026-4-5",
            "2027-3-28",
            "2028-4-16",
        ]);
        expect([2024, 2025, 2026, 2027, 2028].map((year) => date(orthodoxEaster(year)))).toEqual([
            "2024-5-5",
            "2025-4-20",
            "2026-4-12",
            "2027-5-2",
            "2028-4-16",
        ]);
    });

    it("has an ornament for the days of each holiday", () => {
        const days = {
            "2026-12-24": "pavuk",
            "2026-12-31": "malanka",
            "2027-01-01": "malanka",
            "2027-02-06": "jianzhi",
            "2027-03-20": "nowruz",
            "2027-05-02": "pysanka",
            "2027-05-20": "vyshyvanka",
            "2027-06-24": "kupala",
            "2027-08-24": "nyva",
            "2027-10-29": "kolam",
            "2027-10-31": "samhain",
            "2027-11-02": "papel",
            "2027-09-10": undefined,
        };
        for (const [day, id] of Object.entries(days)) expect([day, holidayOrnament(on(day))]).toEqual([day, id]);
    });

    it("changes every hour within its group, from the one chosen", () => {
        const noon = on("2027-09-10");
        const since = Math.floor(noon.getTime() / 3_600_000);
        const after = (hours: number): Date => new Date(noon.getTime() + hours * 3_600_000);
        const seen = [0, 1, 2, 3].map((hours) => currentOrnament({ id: "forest", since }, after(hours)));
        expect(seen).toEqual(["forest", "sea", "meadow", "forest"]);
        expect(currentOrnament({ id: "forest", since, hourly: false }, after(1))).toBe("forest");
        expect(currentOrnament({ id: "samhain", since }, after(1))).toBe("samhain");
        expect(currentOrnament({ id: "none", since }, after(1))).toBe("none");
    });

    it("prefers a chat's own, then a holiday's, then the one for all chats", () => {
        const settings = {
            wallpaper: { id: "kilim", holidays: true, hourly: false },
            chat_wallpapers: { "!a": "cats", "!b": "none" },
        };
        expect(wallpaperOf(settings, "!a", on("2026-12-24"))).toBe("cats");
        expect(wallpaperOf(settings, "!b", on("2026-12-24"))).toBeUndefined();
        expect(wallpaperOf(settings, "!c", on("2026-12-24"))).toBe("pavuk");
        expect(wallpaperOf(settings, "!c", on("2027-09-10"))).toBe("kilim");
        expect(wallpaperOf(settings, "!c", on("2026-12-24"), true)).toBe("korovai");
        expect(wallpaperOf({ wallpaper: { id: "of a newer version" } }, "!c")).toBeUndefined();
        expect(wallpaperOf({}, "!c", on("2026-12-24"))).toBeOneOf([
            "persian",
            "bukhara",
            "kilim",
            "suzani",
            "shyrdak",
            "beniourain",
        ]);
        expect(wallpaperOf({ wallpaper: { id: "none" } }, "!c")).toBeUndefined();
    });
});
