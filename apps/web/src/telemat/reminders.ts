/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    EventType,
    type MatrixClient,
    type MatrixEvent,
    RelationType,
    type Room,
    RoomEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { isOneToOne } from "./people";
import { formatSendAt } from "./scheduled";

/**
 * Messages the user wants to come back to: at a time, or "to answer", without one. In the account data, so every
 * device and Telemat for Android have the same ones (telemat-server docs/FORMAT.md). It isn't encrypted, so it says
 * which message, never what's in it.
 */
export const REMINDERS_TYPE = "app.telemat.reminders";
export const REMINDERS_UPDATE_EVENT = "telemat.reminders_update";

export interface Reminder {
    eventId: string;
    roomId: string;
    /** When to remind, in ms since the epoch; none for a message that only waits for an answer. */
    at?: number;
    created: number;
}

interface StoredReminders {
    reminders?: Record<string, { room_id?: unknown; at?: unknown; created?: unknown }>;
    /** Chats whose messages up to a time need no answer: they leave "Unanswered". */
    no_answer?: Record<string, number>;
}

type RemindersEventHandlerMap = { [REMINDERS_UPDATE_EVENT]: () => void };

// Which reminders this device has shown a notification for already.
const SHOWN_KEY = "telemat_reminders_shown";
// So many of the last are remembered also when they're gone, as "Undo" brings them back.
const MAX_SHOWN = 100;
// setTimeout can't wait longer than about 24 days.
const MAX_WAIT_MS = 24 * 60 * 60 * 1000;
// Older reactions come with the first sync, and were counted when they were made.
const NEW_REACTION_MS = 60 * 1000;

class Reminders extends TypedEventEmitter<typeof REMINDERS_UPDATE_EVENT, RemindersEventHandlerMap> {
    /** The ones that are due first, then by time, then those without one. */
    public all: Reminder[] = [];
    private noAnswer: Record<string, number> = {};
    private client?: MatrixClient;
    private beforeNoAnswer?: StoredReminders;
    private timer?: ReturnType<typeof setTimeout>;
    private notify?: (reminder: Reminder) => void;
    /** Changes go one after another, each on top of the one before. */
    private saving: Promise<unknown> = Promise.resolve();

    /** Follows the account's reminders for the client's life, and calls `notify` with each that comes due. */
    public start(client: MatrixClient, notify: (reminder: Reminder) => void): void {
        this.client?.off(ClientEvent.AccountData, this.onAccountData);
        this.client?.off(RoomEvent.Timeline, this.onTimeline);
        this.client = client;
        this.notify = notify;
        client.on(ClientEvent.AccountData, this.onAccountData);
        client.on(RoomEvent.Timeline, this.onTimeline);
        this.read();
    }

    public of(eventId: string | undefined): Reminder | undefined {
        return this.all.find((reminder) => reminder.eventId === eventId);
    }

    /** Whether a message of the chat waits for an answer. */
    public hasToAnswer(roomId: string): boolean {
        return this.all.some((reminder) => reminder.roomId === roomId && reminder.at === undefined);
    }

    /** Until when the chat's messages need no answer, in ms since the epoch. */
    public noAnswerUntil(roomId: string): number {
        return this.noAnswer[roomId] ?? 0;
    }

    /** Reminds of a message at a time, or keeps it as "to answer"; one there already is changed. */
    public set(roomId: string, eventId: string, at?: number): Promise<void> {
        return this.change((content) => {
            const created = this.of(eventId)?.created ?? Date.now();
            content.reminders = { ...content.reminders, [eventId]: { room_id: roomId, created, ...(at && { at }) } };
        });
    }

    public remove(eventId: string): Promise<void> {
        return this.change((content) => {
            const { [eventId]: _removed, ...rest } = content.reminders ?? {};
            content.reminders = rest;
        });
    }

    /** The chats' messages so far need no answer. */
    public setNoAnswer(roomIds: string[]): Promise<void> {
        this.beforeNoAnswer = this.stored();
        return this.change((content) => {
            content.no_answer = {
                ...content.no_answer,
                ...Object.fromEntries(roomIds.map((roomId) => [roomId, Date.now()])),
            };
            // Those marked in it are done as well.
            content.reminders = Object.fromEntries(
                Object.entries(content.reminders ?? {}).filter(
                    ([, r]) => !roomIds.includes(r.room_id as string) || r.at !== undefined,
                ),
            );
        });
    }

    /** Takes the last {@link setNoAnswer} back, with the marks it removed. */
    public undoNoAnswer(roomIds: string[]): Promise<void> {
        const before = this.beforeNoAnswer;
        return this.change((content) => {
            const isOfThem = (roomId: unknown): boolean => roomIds.includes(roomId as string);
            content.no_answer = Object.fromEntries([
                ...Object.entries(content.no_answer ?? {}).filter(([roomId]) => !isOfThem(roomId)),
                ...Object.entries(before?.no_answer ?? {}).filter(([roomId]) => isOfThem(roomId)),
            ]);
            const marks = Object.entries(before?.reminders ?? {}).filter(([, r]) => isOfThem(r.room_id));
            content.reminders = { ...Object.fromEntries(marks), ...content.reminders };
        });
    }

    private change(edit: (content: StoredReminders) => void): Promise<void> {
        const client = this.client;
        if (!client) return Promise.reject(new Error("Not signed in"));
        const saved = this.saving.then(async () => {
            const content = { ...this.stored() };
            edit(content);
            await client.setAccountData(REMINDERS_TYPE as never, content as never);
        });
        this.saving = saved.catch(() => {});
        return saved;
    }

    private stored(): StoredReminders {
        return (this.client?.getAccountData(REMINDERS_TYPE as never)?.getContent() as StoredReminders) ?? {};
    }

    private onAccountData = (event: MatrixEvent): void => {
        if ((event.getType() as string) === REMINDERS_TYPE) this.read();
    };

    /**
     * A message the user answers is no longer to be answered: with a reply, or in a one-to-one chat where it's the
     * only one, with anything written.
     */
    private onTimeline = (event: MatrixEvent, room?: Room, toStart?: boolean): void => {
        if (toStart || event.getSender() !== this.client?.getUserId()) return;
        if (room && event.getType() === EventType.Reaction) this.onReaction(event, room);
        if (this.all.length === 0) return;
        const answered = event.replyEventId;
        const reminder = answered ? this.of(answered) : this.onlyToAnswer(event, room);
        if (reminder && reminder.created < event.getTs()) {
            this.remove(reminder.eventId).catch((e) => logger.warn("Telemat: couldn't end the reminder", e));
        }
    };

    /** A reaction is an answer too. Telemat for Android can't tell from its list of chats, so it's told. */
    private onReaction(event: MatrixEvent, room: Room): void {
        const ts = event.getTs();
        if (ts < Date.now() - NEW_REACTION_MS || ts <= this.noAnswerUntil(room.roomId) || !isOneToOne(room)) return;
        this.change((content) => {
            content.no_answer = { ...content.no_answer, [room.roomId]: ts };
        }).catch((e) => logger.warn("Telemat: couldn't keep that the chat was answered", e));
    }

    private onlyToAnswer(event: MatrixEvent, room?: Room): Reminder | undefined {
        const type = event.getType();
        const isMessage = type === EventType.RoomMessage || type === EventType.RoomMessageEncrypted;
        if (!room || !isMessage || event.isRelation(RelationType.Replace) || !isOneToOne(room)) return undefined;
        const waiting = this.all.filter((r) => r.roomId === room.roomId && r.at === undefined);
        return waiting.length === 1 ? waiting[0] : undefined;
    }

    private read(): void {
        const { reminders, no_answer: noAnswer } = this.stored();
        this.noAnswer = noAnswer ?? {};
        this.all = Object.entries(reminders ?? {})
            .filter(([, r]) => typeof r?.room_id === "string")
            .map(([eventId, r]) => ({
                eventId,
                roomId: r.room_id as string,
                at: typeof r.at === "number" ? r.at : undefined,
                created: typeof r.created === "number" ? r.created : 0,
            }))
            .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.created - b.created);
        this.checkDue();
        this.emit(REMINDERS_UPDATE_EVENT);
    }

    /** Notifies of those that came due, also while the app was closed, and waits for the next one. */
    private checkDue = (): void => {
        clearTimeout(this.timer);
        const now = Date.now();
        const timed = this.all.filter((reminder) => reminder.at !== undefined);
        const key = (reminder: Reminder): string => `${reminder.eventId} ${reminder.at}`;
        const shown = readShown();
        const due = timed.filter((reminder) => reminder.at! <= now);
        for (const reminder of due) if (!shown.includes(key(reminder))) this.notify?.(reminder);
        const keys = due.map(key);
        writeShown([...shown.filter((k) => !keys.includes(k)).slice(-MAX_SHOWN), ...keys]);
        const next = timed.find((reminder) => reminder.at! > now);
        if (!next) return;
        this.timer = setTimeout(
            () => {
                this.checkDue();
                this.emit(REMINDERS_UPDATE_EVENT);
            },
            Math.min(next.at! - now + 500, MAX_WAIT_MS),
        );
    };
}

function readShown(): string[] {
    try {
        const shown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "[]");
        return Array.isArray(shown) ? shown : [];
    } catch {
        return [];
    }
}

function writeShown(shown: string[]): void {
    try {
        localStorage.setItem(SHOWN_KEY, JSON.stringify(shown));
    } catch (e) {
        logger.warn("Telemat: couldn't keep which reminders were shown", e);
    }
}

export const reminders = new Reminders();

/** Whether its time has come. */
export function isDue(reminder: Reminder): boolean {
    return reminder.at !== undefined && reminder.at <= Date.now();
}

/** In a few words, e.g. "Reminder tomorrow at 9:00" or "To answer". */
export function describeReminder(reminder: Reminder): string {
    if (reminder.at === undefined) return "To answer";
    return `${isDue(reminder) ? "Reminded" : "Reminder"} ${formatSendAt(reminder.at)}`;
}

/** The times offered, soonest first. */
export function reminderPresets(now = new Date()): { label: string; time: number }[] {
    const at = (days: number, hour: number): Date => {
        const date = new Date(now);
        date.setDate(date.getDate() + days);
        date.setHours(hour, 0, 0, 0);
        return date;
    };
    const presets = [
        { label: "In 1 hour", time: now.getTime() + 60 * 60 * 1000 },
        { label: "This evening", time: at(0, 20).getTime() },
        { label: "Tomorrow morning", time: at(1, 8).getTime() },
        { label: "Next Monday", time: at((8 - now.getDay()) % 7 || 7, 8).getTime() },
    ];
    // Monday is tomorrow on a Sunday, and the evening may be here already.
    return presets.filter(
        (preset, i) =>
            preset.time > now.getTime() + 30 * 60 * 1000 && !presets.slice(0, i).some((p) => p.time === preset.time),
    );
}
