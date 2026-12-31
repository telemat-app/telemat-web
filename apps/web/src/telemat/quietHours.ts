/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import type SpaceStore from "../stores/spaces/SpaceStore";
import { getTelematSettings } from "./settings";

/** When a tab's chats notify: on these days, 1 for Monday to 7 for Sunday, between two times of the device's clock. */
export interface NotifyHours {
    days: number[];
    /** "HH:MM". An end before the start is on the next day; the same time is the whole day. */
    from: string;
    to: string;
}

/** The key of the hours of every chat that's in no tab with its own. */
export const ALL_CHATS = "all";

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Whether these hours have the time in them. */
export function isWithin({ days, from, to }: NotifyHours, date = new Date()): boolean {
    const minutes = date.getHours() * 60 + date.getMinutes();
    const [start, end] = [from, to].map(toMinutes);
    const today = date.getDay() || 7;
    const yesterday = today === 1 ? 7 : today - 1;
    if (start === end) return days.includes(today);
    if (start < end) return days.includes(today) && minutes >= start && minutes < end;
    return (days.includes(today) && minutes >= start) || (days.includes(yesterday) && minutes < end);
}

function toMinutes(time: string): number {
    const [hours, minutes] = time.split(":").map(Number);
    return (hours || 0) * 60 + (minutes || 0);
}

/** Whether a chat is quiet now: outside the hours of its tabs, or without any there, of all chats. */
export function isQuietNow(room: Room, spaceStore: SpaceStore, date = new Date()): boolean {
    const hours = getTelematSettings().notify_hours ?? {};
    const own = Object.entries(hours).filter(
        ([space]) => space !== ALL_CHATS && spaceStore.getSpaceFilteredRoomIds(space).has(room.roomId),
    );
    if (own.length > 0) return !own.some(([, tab]) => isWithin(tab, date));
    return !!hours[ALL_CHATS] && !isWithin(hours[ALL_CHATS], date);
}

/** The hours in a few words, e.g. "Mon–Fri, 09:00–18:00". */
export function describeHours({ days, from, to }: NotifyHours): string {
    if (days.length === 0) return "Never";
    const runs: number[][] = [];
    for (const day of [...days].sort()) {
        const run = runs.at(-1);
        if (run?.at(-1) === day - 1) run.push(day);
        else runs.push([day]);
    }
    const names = runs.map((run) =>
        run.length > 2
            ? `${DAY_NAMES[run[0] - 1]}–${DAY_NAMES[run.at(-1)! - 1]}`
            : run.map((day) => DAY_NAMES[day - 1]).join(", "),
    );
    const when = days.length === 7 ? "Every day" : names.join(", ");
    return from === to ? `${when}, all day` : `${when}, ${from}–${to}`;
}
