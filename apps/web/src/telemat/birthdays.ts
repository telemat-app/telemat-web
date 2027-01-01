/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { MatrixClientPeg } from "../MatrixClientPeg";
import { authedFetch } from "./authedFetch";
import { people } from "./people";
import { changeTelematSettings, getTelematSettings, type TelematSettings } from "./settings";

/**
 * Birthdays the user wrote down, by a chat with the person: "1990-05-17", or "--05-17" without the year, as in vCards.
 * In the account data, so every device and Telemat for Android have the same ones (telemat-server docs/FORMAT.md).
 */
export interface Birthday {
    month: number;
    day: number;
    year?: number;
}

/** When the user is told, by the clock. */
const HOUR = 9;
// Which ones this device has told of already, by the day.
const SHOWN_KEY = "telemat_birthdays_shown";
const CHECK_MS = 10 * 60 * 1000;

export function parseBirthday(text: string | undefined): Birthday | undefined {
    const match = /^(?:-|(\d{4}))-(\d{2})-(\d{2})$/.exec(text ?? "");
    if (!match) return undefined;
    const [year, month, day] = match.slice(1).map((part) => (part ? Number(part) : undefined));
    return month! >= 1 && month! <= 12 && day! >= 1 && day! <= daysIn(month!)
        ? { month: month!, day: day!, year }
        : undefined;
}

export function formatStored({ month, day, year }: Birthday): string {
    const two = (n: number): string => String(n).padStart(2, "0");
    return `${year ? String(year).padStart(4, "0") : "-"}-${two(month)}-${two(day)}`;
}

/** The days of a month, in the longest year. */
export const daysIn = (month: number): number => new Date(2024, month, 0).getDate();

/** The day it's celebrated in a year: those born on 29 February do on the 28th, in most years. */
function inYear({ month, day }: Birthday, year: number): Date {
    return new Date(year, month - 1, Math.min(day, new Date(year, month, 0).getDate()));
}

/** Today's, or the next one. */
export function nextBirthday(birthday: Birthday, now = new Date()): { date: Date; inDays: number; age?: number } {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let date = inYear(birthday, today.getFullYear());
    if (date < today) date = inYear(birthday, today.getFullYear() + 1);
    const age = birthday.year ? date.getFullYear() - birthday.year : 0;
    return {
        date,
        inDays: Math.round((date.getTime() - today.getTime()) / 86_400_000),
        age: age > 0 ? age : undefined,
    };
}

/** The birthday of the person a chat is with, also if it was written down in another of their chats. */
export function birthdayOf(room: Room, settings: TelematSettings = getTelematSettings()): Birthday | undefined {
    if (!settings.birthdays) return undefined;
    for (const { roomId } of people.chatsOf(room)) {
        const birthday = parseBirthday(settings.birthdays[roomId]);
        if (birthday) return birthday;
    }
    return undefined;
}

export function isBirthdayToday(room: Room, settings?: TelematSettings): boolean {
    const birthday = birthdayOf(room, settings);
    return !!birthday && nextBirthday(birthday).inDays === 0;
}

/** Writes it down, or takes it away. */
export async function setBirthday(room: Room, birthday: Birthday | undefined): Promise<void> {
    const ids = people.chatsOf(room).map(({ roomId }) => roomId);
    await changeTelematSettings((settings) => {
        const others = Object.entries(settings.birthdays ?? {}).filter(([id]) => !ids.includes(id));
        if (birthday) others.push([room.roomId, formatStored(birthday)]);
        return { ...settings, birthdays: Object.fromEntries(others) };
    });
}

/** Everyone's, the soonest first. */
export function comingBirthdays(
    client: MatrixClient,
    settings: TelematSettings,
): { room: Room; birthday: Birthday; next: ReturnType<typeof nextBirthday> }[] {
    return Object.entries(settings.birthdays ?? {})
        .flatMap(([roomId, text]) => {
            const room = client.getRoom(roomId);
            const birthday = parseBirthday(text);
            return room && birthday ? [{ room, birthday, next: nextBirthday(birthday) }] : [];
        })
        .sort((a, b) => a.next.inDays - b.next.inDays);
}

interface TelegramBirthdays {
    birthdays: { room_id: string; birthday: string }[];
    /** How many of the people have been looked up, as Telegram tells one at a time. */
    checked: number;
    total: number;
    done: boolean;
}

/** The birthdays people show to the user on Telegram, as far as its bridge has looked them up. */
export async function telegramBirthdays(client: MatrixClient): Promise<TelegramBirthdays> {
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/bridge`);
    url.searchParams.set("bridge", "telegram");
    url.searchParams.set("path", "/v3/seva/birthdays");
    const response = await authedFetch(client, url);
    if (!response.ok) throw new Error(`The bridge answered ${response.status}`);
    return response.json();
}

/** Writes down those that aren't yet, by any chat with the person, and says how many. */
export async function addBirthdays(client: MatrixClient, found: TelegramBirthdays["birthdays"]): Promise<number> {
    let added: [string, string][] = [];
    await changeTelematSettings((settings) => {
        added = found.flatMap(({ room_id: roomId, birthday }): [string, string][] => {
            const room = client.getRoom(roomId);
            return room && parseBirthday(birthday) && !birthdayOf(room, settings) ? [[roomId, birthday]] : [];
        });
        return added.length
            ? { ...settings, birthdays: { ...settings.birthdays, ...Object.fromEntries(added) } }
            : settings;
    });
    return added.length;
}

/** Tells of the day's birthdays, each once on this device, and of tomorrow's where the user wants that. */
export function watchBirthdays(tell: (room: Room, isTomorrow: boolean) => void): () => void {
    const check = (): void => {
        const client = MatrixClientPeg.get();
        const now = new Date();
        if (!client || now.getHours() < HOUR) return;
        const settings = getTelematSettings();
        const day = now.toDateString();
        const [shownDay, ...shown] = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "[]") as string[];
        const known = new Set(shownDay === day ? shown : []);
        for (const { room, next } of comingBirthdays(client, settings)) {
            const isTomorrow = next.inDays === 1;
            if (known.has(room.roomId) || !(next.inDays === 0 || (isTomorrow && settings.birthday_day_before)))
                continue;
            known.add(room.roomId);
            tell(room, isTomorrow);
        }
        localStorage.setItem(SHOWN_KEY, JSON.stringify([day, ...known]));
    };
    const first = setTimeout(check, 5000);
    const timer = setInterval(check, CHECK_MS);
    return () => {
        clearTimeout(first);
        clearInterval(timer);
    };
}
