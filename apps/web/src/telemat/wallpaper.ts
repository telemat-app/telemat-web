/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useTheme } from "../hooks/useTheme";
import { getCustomTheme } from "../theme";
import catalogue from "./ornaments.json";
import { changeTelematSettings, type TelematSettings } from "./settings";

/** Whether the theme shown now is a dark one. */
export function useIsDark(): boolean {
    const { effectiveTheme } = useTheme();
    if (!effectiveTheme.startsWith("custom-")) return effectiveTheme.includes("dark");
    try {
        return !!getCustomTheme(effectiveTheme.slice("custom-".length)).is_dark;
    } catch {
        // It's no longer in the config.
        return false;
    }
}

/** How much of an ornament is seen behind the messages. */
export type WallpaperStrength = "soft" | "medium" | "rich";

export interface Wallpaper {
    /** An ornament of the catalogue, or "none"; unset, the default one. */
    id?: string;
    strength?: WallpaperStrength;
    /** Whether a holiday's ornament takes its place on the days of the holiday. */
    holidays?: boolean;
    /** Whether it changes every hour to the next one of its group; unset, it does. */
    hourly?: boolean;
    /** The hour it was chosen in, counted from 1970: it's the first to be seen. */
    since?: number;
}

export interface Ornament {
    id: string;
    title: string;
    about: string;
    /** Changes with the drawing. */
    version: string;
}

/** The ornaments to choose from; they're drawn by make.py of telemat-server, for the Android app too. */
export const ORNAMENTS: { group: string; ornaments: Ornament[] }[] = catalogue;

export const OPACITY: Record<WallpaperStrength, number> = { soft: 0.35, medium: 0.6, rich: 1 };

/** The ornament of who hasn't chosen one, or none. */
export const DEFAULT_ORNAMENT = "persian";

const BY_ID = new Map(ORNAMENTS.flatMap(({ ornaments }) => ornaments).map((ornament) => [ornament.id, ornament]));

// The first day of each: both follow the moon, so they're listed.
const LUNAR_NEW_YEAR = ["2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08"]; // prettier-ignore
const DIWALI = ["2027-10-29", "2028-10-17", "2029-11-05", "2030-10-26", "2031-11-14", "2032-11-02", "2033-10-22", "2034-11-10", "2035-10-30"]; // prettier-ignore

/** Days from one date to another, by the calendar. */
const days = (from: Date, to: Date): number =>
    Math.round(
        (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
            Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
            86_400_000,
    );

/** Western Easter, by the Gregorian calendar. */
export function easter(year: number): Date {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Orthodox Easter, by the Julian calendar, as a date of ours; 13 days apart until 2099. */
export function orthodoxEaster(year: number): Date {
    const d = (19 * (year % 19) + 15) % 30;
    const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
    const n = d + e + 114;
    return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1 + 13);
}

/** The ornament of the holiday a day belongs to. */
export function holidayOrnament(day: Date): string | undefined {
    const year = day.getFullYear();
    const date = (day.getMonth() + 1) * 100 + day.getDate();
    const isIn = (from: number, to: number): boolean => date >= from && date <= to;
    const isNear = (holiday: Date, before: number, after: number): boolean => {
        const distance = days(holiday, day);
        return distance >= -before && distance <= after;
    };
    const isListed = (list: string[], before: number, after: number): boolean =>
        list.some((iso) => isNear(new Date(`${iso}T00:00:00`), before, after));

    // Christmas, by both calendars, and New Year, by both too.
    if (isIn(1223, 1227) || isIn(106, 107)) return "pavuk";
    if (date >= 1230 || date <= 102 || isIn(113, 114)) return "malanka";
    if (isListed(LUNAR_NEW_YEAR, 1, 2)) return "jianzhi";
    if (isIn(319, 322)) return "nowruz";
    if (isNear(easter(year), 2, 1) || isNear(orthodoxEaster(year), 2, 1)) return "pysanka";
    // Vyshyvanka Day is the third Thursday of May.
    if (day.getMonth() === 4 && day.getDay() === 4 && day.getDate() >= 15 && day.getDate() <= 21) return "vyshyvanka";
    if (isIn(623, 624) || isIn(706, 707)) return "kupala";
    if (isIn(823, 824)) return "nyva";
    if (isListed(DIWALI, 1, 1)) return "kolam";
    if (isIn(1030, 1031)) return "samhain";
    if (isIn(1101, 1102)) return "papel";
    return undefined;
}

const HOUR = 3_600_000;

/** The group of an ornament, if its ornaments take turns: those of holidays wait for their days. */
const turnsOf = (id: string): Ornament[] | undefined =>
    ORNAMENTS.find(({ group, ornaments }) => group !== "Holidays" && ornaments.some((o) => o.id === id))?.ornaments;

/** The ornament for all chats at a time, as they change every hour. */
export function currentOrnament(wallpaper: Wallpaper | undefined, now: Date): string {
    const id = wallpaper?.id ?? DEFAULT_ORNAMENT;
    const turns = wallpaper?.hourly === false ? undefined : turnsOf(id);
    if (!turns) return id;
    const hours = Math.max(0, Math.floor(now.getTime() / HOUR) - (wallpaper?.since ?? 0));
    return turns[(turns.findIndex((o) => o.id === id) + hours) % turns.length].id;
}

/** The ornament behind a chat's messages on a day: the chat's own, its person's birthday's or a holiday's, or the one for all, which is also that of no chat. */
export function wallpaperOf(
    settings: TelematSettings,
    roomId: string | undefined,
    day = new Date(),
    isBirthday = false,
): string | undefined {
    const holiday = isBirthday ? "korovai" : holidayOrnament(day);
    const general = (settings.wallpaper?.holidays && holiday) || currentOrnament(settings.wallpaper, day);
    const id = (roomId && settings.chat_wallpapers?.[roomId]) || general;
    // Another version of the app may have more of them.
    return BY_ID.has(id) ? id : undefined;
}

export const ornamentUrl = (id: string, isDark: boolean): string =>
    `ornaments/${id}-${isDark ? "dark" : "light"}.svg?${BY_ID.get(id)?.version}`;

export async function setWallpaper(values: Wallpaper): Promise<void> {
    await changeTelematSettings((settings) => ({ ...settings, wallpaper: { ...settings.wallpaper, ...values } }));
}

/** Chooses the ornament for all chats, "none" for a plain background. */
export const chooseWallpaper = (id: string): Promise<void> =>
    setWallpaper({ id, since: Math.floor(Date.now() / HOUR) });

/** Gives a chat its own, or all those with a person, "none" for a plain one, or takes it away. */
export async function setChatWallpaper(roomIds: string[], id: string | undefined): Promise<void> {
    await changeTelematSettings((settings) => {
        const wallpapers = { ...settings.chat_wallpapers };
        for (const roomId of roomIds) {
            if (id) wallpapers[roomId] = id;
            else delete wallpapers[roomId];
        }
        return { ...settings, chat_wallpapers: wallpapers };
    });
}
