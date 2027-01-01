/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    type MatrixClient,
    type MatrixEvent,
    type Room,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";

import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { isOneToOne, people } from "./people";
import { isWithin } from "./quietHours";
import { changeTelematSettings, getTelematSettings, type TelematSettings } from "./settings";

/**
 * What makes the app calmer, each part off until it's wanted, on all the user's devices
 * (telemat-server docs/FORMAT.md).
 */
export interface CalmSettings {
    /** Unread chats have a dot rather than how many messages there are. */
    dots?: boolean;
    /** The chat list has the names only, not what was written. */
    hide_previews?: boolean;
    /** The hours, "HH:MM", with warmer colours and dots. */
    evening?: { from: string; to: string };
    /** When groups and channels notify, together: "HH:MM", in order. Without any, at once. */
    digest?: string[];
    /** Only the favourite chats are listed and notify, until a time in ms if there's one. */
    focus?: { on: boolean; until?: number };
}

export const DEFAULT_EVENING = { from: "21:00", to: "07:00" };
/** Three times a day was the best for people's stress and attention, better than every hour or never (Fitz et al., 2019). */
export const DIGESTS: [label: string, times: string[]][] = [
    ["At once", []],
    ["Three times a day", ["09:00", "15:00", "21:00"]],
    ["Once a day", ["20:00"]],
];

export interface CalmState {
    isEvening: boolean;
    isFocused: boolean;
    focusUntil?: number;
    /** Whether dots stand for the numbers now. */
    dots: boolean;
    hidePreviews: boolean;
}

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export function calmAt(calm: CalmSettings | undefined, now: Date): CalmState {
    const isEvening = !!calm?.evening && isWithin({ days: EVERY_DAY, ...calm.evening }, now);
    const until = calm?.focus?.until;
    const isFocused = !!calm?.focus?.on && (!until || until > now.getTime());
    return {
        isEvening,
        isFocused,
        focusUntil: isFocused ? until : undefined,
        dots: !!calm?.dots || isEvening,
        hidePreviews: !!calm?.hide_previews,
    };
}

/** The last of the times of the day to have come, today or yesterday. */
export function lastDigest(times: string[], now: Date): Date | undefined {
    return [0, -1]
        .flatMap((days) =>
            times.map((time) => {
                const [hours, minutes] = time.split(":").map(Number);
                return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hours, minutes);
            }),
        )
        .filter((date) => date <= now)
        .sort((a, b) => b.getTime() - a.getTime())[0];
}

export const CALM_UPDATE_EVENT = "telemat.calm_update";

class Calm extends TypedEventEmitter<typeof CALM_UPDATE_EVENT, { [CALM_UPDATE_EVENT]: () => void }> {
    public state: CalmState = calmAt(undefined, new Date());
    private client?: MatrixClient;
    private timer?: number;
    private checked = new Date();
    private onDigest?: (since: Date) => void;

    /** @param onDigest - called when groups and channels are to notify, with when they did before. */
    public start(client: MatrixClient, onDigest: (since: Date) => void): void {
        this.stop();
        this.client = client;
        this.onDigest = onDigest;
        this.checked = new Date();
        client.on(ClientEvent.AccountData, this.onAccountData);
        this.timer = window.setInterval(this.check, 20_000);
        this.check();
    }

    private stop(): void {
        this.client?.off(ClientEvent.AccountData, this.onAccountData);
        clearInterval(this.timer);
    }

    private readonly onAccountData = (event: MatrixEvent): void => {
        if (event.getType() === "app.telemat.settings") this.check();
    };

    private readonly check = (): void => {
        const settings = getTelematSettings().calm;
        const now = new Date();
        const times = settings?.digest ?? [];
        const due = lastDigest(times, now);
        if (due && due > this.checked) this.onDigest?.(lastDigest(times, new Date(due.getTime() - 1)) ?? due);
        this.checked = now;

        const state = calmAt(settings, now);
        if (JSON.stringify(state) === JSON.stringify(this.state)) return;
        this.state = state;
        document.documentElement.toggleAttribute("data-evening", state.isEvening);
        document.documentElement.toggleAttribute("data-focus", state.isFocused);
        this.emit(CALM_UPDATE_EVENT);
    };

    /** Whether a chat is left while the user focuses: a favourite, or another one with the person of a favourite. */
    public isInFocus(room: Room): boolean {
        return !this.state.isFocused || people.chatsOf(room).some((chat) => !!chat.tags[DefaultTagID.Favourite]);
    }

    /** Whether a chat waits for the next time groups and channels notify. */
    public isInDigest(room: Room): boolean {
        return !!getTelematSettings().calm?.digest?.length && !isOneToOne(room);
    }
}

export const calm = new Calm();

export const setCalm = (values: Partial<CalmSettings>): Promise<void> =>
    changeTelematSettings((settings: TelematSettings) => ({ ...settings, calm: { ...settings.calm, ...values } }));

/** For how long to focus, to choose from: what's left of the day comes first while there's enough of it. */
export function focusOptions(now = new Date()): { label: string; until?: number }[] {
    const at = (hours: number, days = 0): number =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hours).getTime();
    return [
        { label: "1 hour", until: now.getTime() + 3_600_000 },
        ...(now.getHours() >= 6 && now.getHours() < 17 ? [{ label: "Until 18:00", until: at(18) }] : []),
        { label: "Until tomorrow", until: at(8, now.getHours() < 4 ? 0 : 1) },
        { label: "Until I end it" },
    ];
}

/** "until 18:00", or with the day if it's another one. */
export function describeUntil(until: number | undefined, now = new Date()): string {
    if (!until) return "until you end it";
    const date = new Date(until);
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
    return date.toDateString() === now.toDateString() ? `until ${time}` : `until ${time} tomorrow`;
}
