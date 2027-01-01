/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { EventType, type IContent, type MatrixClient, MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type RoomMessageEventContent } from "../../@types/url-preview";
import { authedFetch } from "./authedFetch";

/** One delayed event of a scheduled message. */
interface ScheduledPart {
    delayId: string;
    content: IContent;
}

/** A message the homeserver sends later (MSC4140 delayed events), like Telegram's scheduled messages. */
export interface ScheduledMessage {
    /** The first part's. */
    delayId: string;
    roomId: string;
    /** When the homeserver sends it, in ms since the epoch. */
    sendAt: number;
    /** In the order they're sent: one for a text, one per file otherwise, the last with the text as its caption. */
    parts: ScheduledPart[];
}

/** On events with files scheduled here: which of them were scheduled together, in `group`. */
const SCHEDULED_KEY = "app.telemat.scheduled";

/** How much later each file is sent than the one before it, so that they arrive in order. */
const PART_INTERVAL_MS = 1000;

export const SCHEDULED_UPDATE_EVENT = "telemat.scheduled_update";

/** One delayed event, as Synapse (`delay`, `running_since`) or the newer MSC4140 (`delay_ms`, `delayed_since_ts`) lists it. */
interface DelayedEventItem {
    delay_id: string;
    room_id: string;
    type: string;
    state_key?: string;
    content: IContent;
    delay?: number;
    running_since?: number;
    delay_ms?: number;
    delayed_since_ts?: number;
}

/** The user's scheduled messages, which the homeserver keeps, so every device sees and can change them. */
class ScheduledMessages extends EventEmitter {
    public messages: ScheduledMessage[] = [];
    private timer?: ReturnType<typeof setTimeout>;

    /** The scheduled messages of a room, soonest first. */
    public inRoom(roomId: string): ScheduledMessage[] {
        return this.messages.filter((m) => m.roomId === roomId);
    }

    public async refresh(client: MatrixClient): Promise<void> {
        try {
            const response = (await client._unstable_getDelayedEvents()) as {
                delayed_events?: DelayedEventItem[];
                scheduled?: DelayedEventItem[];
            };
            const items = response.delayed_events ?? response.scheduled ?? [];
            const events = items
                .filter(
                    (item) =>
                        (item.type === EventType.RoomMessage || item.type === EventType.RoomMessageEncrypted) &&
                        item.state_key === undefined,
                )
                .map((item) => ({
                    delayId: item.delay_id,
                    roomId: item.room_id,
                    content: item.content,
                    sendAt: (item.running_since ?? item.delayed_since_ts ?? 0) + (item.delay ?? item.delay_ms ?? 0),
                }));
            // One scheduled in an encrypted chat is encrypted already: the user's devices have its key, to show it.
            await Promise.all(
                events.map(async (event) => {
                    if (!event.content.ciphertext) return;
                    event.content = (await decryptScheduled(client, event)) ?? event.content;
                }),
            );
            this.messages = groupScheduled(events);
            this.refreshOnceSent(client);
            this.emit(SCHEDULED_UPDATE_EVENT);
        } catch (e) {
            logger.warn("Couldn't list the scheduled messages", e);
        }
    }

    /** Sent ones leave the list once their time has come. */
    private refreshOnceSent(client: MatrixClient): void {
        clearTimeout(this.timer);
        if (this.messages.length === 0) return;
        const wait = Math.max(1000, this.messages[0].sendAt - Date.now() + 2000);
        this.timer = setTimeout(() => void this.refresh(client), Math.min(wait, 60 * 60 * 1000));
    }

    /** Has the homeserver send a text, or uploaded files, which are one message here. All of them are scheduled or none. */
    public async schedule(
        client: MatrixClient,
        roomId: string,
        threadId: string | null,
        contents: RoomMessageEventContent[],
        sendAt: number,
    ): Promise<void> {
        await this.sendDelayed(client, roomId, threadId, contents, sendAt);
        await this.refresh(client);
    }

    private async sendDelayed(
        client: MatrixClient,
        roomId: string,
        threadId: string | null,
        contents: IContent[],
        sendAt: number,
    ): Promise<string[]> {
        const mark = contents.some((content) => mediaUris(content).length > 0) && {
            [SCHEDULED_KEY]: { group: crypto.randomUUID() },
        };
        const delay = Math.max(1000, sendAt - Date.now());
        const scheduled: string[] = [];
        try {
            // One after another, each with a longer delay: the homeserver sends them in this order.
            for (const [i, content] of contents.entries()) {
                const { delay_id: delayId } = await client._unstable_sendDelayedEvent(
                    roomId,
                    delay + i * PART_INTERVAL_MS,
                    threadId,
                    EventType.RoomMessage,
                    { ...content, ...mark } as RoomMessageEventContent,
                );
                scheduled.push(delayId);
            }
            return scheduled;
        } catch (e) {
            await Promise.allSettled(scheduled.map((id) => client._unstable_cancelScheduledDelayedEvent(id)));
            throw e;
        }
    }

    /**
     * Changes a scheduled message's text or time. The homeserver can't change one, so a new one is scheduled, then
     * the old one cancelled: the message is never lost. If that one can't be, e.g. as it was just sent, the new one is
     * taken back, so that it isn't sent twice.
     */
    public async replace(client: MatrixClient, message: ScheduledMessage, body: string, sendAt: number): Promise<void> {
        const contents = message.parts.map(({ content }) => content);
        if (body !== scheduledText(message)) contents.push(withText(contents.pop()!, body));
        const scheduled = await this.sendDelayed(client, message.roomId, null, contents, sendAt);
        try {
            // The first is the first to be sent: once it's cancelled, so can the others be.
            await client._unstable_cancelScheduledDelayedEvent(message.parts[0].delayId).catch(async (e) => {
                await Promise.allSettled(scheduled.map((id) => client._unstable_cancelScheduledDelayedEvent(id)));
                throw e;
            });
            for (const { delayId } of message.parts.slice(1))
                await client._unstable_cancelScheduledDelayedEvent(delayId);
        } finally {
            await this.refresh(client);
        }
    }

    /** Deletes a message before it's sent, and its files. */
    public async cancel(client: MatrixClient, message: ScheduledMessage): Promise<void> {
        const cancelled: IContent[] = [];
        try {
            for (const { delayId, content } of message.parts) {
                await client._unstable_cancelScheduledDelayedEvent(delayId);
                cancelled.push(content);
            }
        } finally {
            // Only files uploaded to be scheduled: another app may have scheduled one that's used elsewhere.
            const unused = cancelled.filter((content) => content[SCHEDULED_KEY]).flatMap(mediaUris);
            void deleteMedia(client, unused);
            await this.refresh(client);
        }
    }

    public async sendNow(client: MatrixClient, message: ScheduledMessage): Promise<void> {
        try {
            for (const { delayId } of message.parts) await client._unstable_sendScheduledDelayedEvent(delayId);
        } finally {
            await this.refresh(client);
        }
    }
}

export const scheduledMessages = new ScheduledMessages();

/** A delayed event, as the homeserver lists it. */
interface DelayedMessage extends ScheduledPart {
    roomId: string;
    sendAt: number;
}

/** The scheduled messages, soonest first: the events scheduled together are one. */
export function groupScheduled(events: DelayedMessage[]): ScheduledMessage[] {
    const messages = new Map<string, ScheduledMessage>();
    for (const { delayId, roomId, content, sendAt } of [...events].sort((a, b) => a.sendAt - b.sendAt)) {
        const group = content[SCHEDULED_KEY]?.group;
        const key = typeof group === "string" ? `${roomId} ${group}` : delayId;
        const message = messages.get(key);
        if (message) message.parts.push({ delayId, content });
        else messages.set(key, { delayId, roomId, sendAt, parts: [{ delayId, content }] });
    }
    return [...messages.values()];
}

/** The uploaded files of a message: the file itself and its small picture. */
export function mediaUris(content: IContent): string[] {
    const { url, file, info } = content;
    return [url, file?.url, info?.thumbnail_url, info?.thumbnail_file?.url].filter(
        (uri) => typeof uri === "string" && uri.startsWith("mxc://"),
    );
}

/**
 * Deletes files the user uploaded, which aren't used by any message. Matrix has no request for it: where the homeserver
 * doesn't have the module (telemat-server, own_media.py), they stay there, unseen.
 */
export async function deleteMedia(client: MatrixClient, uris: string[]): Promise<void> {
    if (!uris.length) return;
    try {
        const url = `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/delete_media`;
        const response = await authedFetch(client, url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uris }),
        });
        if (!response.ok) logger.warn(`Couldn't delete unused files: HTTP ${response.status}`);
    } catch (e) {
        logger.warn("Couldn't delete unused files", e);
    }
}

/** The same message with another text, or caption: without one, a file's body is its name. */
function withText(content: IContent, text: string): IContent {
    const { format: _format, formatted_body: _formatted, filename, ...rest } = content;
    if (!mediaUris(content).length) return { ...rest, body: text };
    const name = filename ?? content.body;
    return text ? { ...rest, filename: name, body: text } : { ...rest, body: name };
}

async function decryptScheduled(client: MatrixClient, message: DelayedMessage): Promise<IContent | null> {
    const event = new MatrixEvent({
        type: EventType.RoomMessageEncrypted,
        content: message.content,
        room_id: message.roomId,
        sender: client.getSafeUserId(),
        event_id: `$scheduled_${message.delayId}`,
        origin_server_ts: Date.now(),
    });
    try {
        await client.decryptEventIfNeeded(event);
    } catch (e) {
        logger.warn("Couldn't decrypt a scheduled message", e);
    }
    return event.isDecryptionFailure() || event.getType() !== EventType.RoomMessage ? null : event.getContent();
}

/** Whether a scheduled message's text is known, to change it: not one encrypted by a device without its key. */
export function canEditScheduled(message: ScheduledMessage): boolean {
    return message.parts.every(({ content }) => typeof content.body === "string" && !content.ciphertext);
}

export function hasScheduledFiles(message: ScheduledMessage): boolean {
    return message.parts.some(({ content }) => mediaUris(content).length > 0);
}

/** What was written: the text, or the caption of files, which may be empty. */
export function scheduledText(message: ScheduledMessage): string {
    const { body, filename, ciphertext } = message.parts[message.parts.length - 1].content;
    if (ciphertext || typeof body !== "string") return "";
    if (hasScheduledFiles(message) && (filename === undefined || filename === body)) return "";
    return body;
}

/** What a scheduled message shows: its text, which an encrypted one may not show here, or how many files it has. */
export function scheduledMessageText(message: ScheduledMessage): string {
    const text = scheduledText(message);
    if (text) return text;
    if (!hasScheduledFiles(message)) return "Encrypted message";
    const count = message.parts.length;
    const isAll = (type: MsgType): boolean => message.parts.every(({ content }) => content.msgtype === type);
    const noun = isAll(MsgType.Image) ? "photo" : isAll(MsgType.Video) ? "video" : "file";
    return count === 1 ? noun[0].toUpperCase() + noun.slice(1) : `${count} ${noun}s`;
}

/** The scheduled messages, soonest first, by the day they're sent on. */
export function scheduledByDay(
    messages: ScheduledMessage[],
    now = new Date(),
): { day: string; messages: ScheduledMessage[] }[] {
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const days = new Map<string, ScheduledMessage[]>();
    for (const message of messages) {
        const date = new Date(message.sendAt);
        let day = date.toLocaleDateString(undefined, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
        });
        if (date.toDateString() === now.toDateString()) day = "Today";
        else if (date.toDateString() === tomorrow.toDateString()) day = "Tomorrow";
        days.set(day, [...(days.get(day) ?? []), message]);
    }
    return [...days].map(([day, messages]) => ({ day, messages }));
}

export function formatSendTime(sendAt: number): string {
    return new Date(sendAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function formatSendAt(sendAt: number): string {
    const date = new Date(sendAt);
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    const time = formatSendTime(sendAt);
    if (date.toDateString() === today.toDateString()) return `today at ${time}`;
    if (date.toDateString() === tomorrow.toDateString()) return `tomorrow at ${time}`;
    return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" })} at ${time}`;
}

/** The next time it's this hour, at least a few minutes from now. */
function nextAt(hour: number, now: Date): Date {
    const date = new Date(now);
    date.setHours(hour, 0, 0, 0);
    if (date.getTime() < now.getTime() + 5 * 60 * 1000) date.setDate(date.getDate() + 1);
    return date;
}

/** The times offered to schedule a message at, the default first: the nearest 8 in the morning, today's before it. */
export function schedulePresets(now = new Date()): { label: string; time: number }[] {
    const morning = nextAt(8, now);
    const evening = nextAt(20, now);
    const inAnHour = new Date(now.getTime() + 60 * 60 * 1000);
    inAnHour.setSeconds(0, 0);
    const isToday = (date: Date): boolean => date.toDateString() === now.toDateString();
    return [
        { label: isToday(morning) ? "This morning" : "Tomorrow morning", time: morning.getTime() },
        { label: "In 1 hour", time: inAnHour.getTime() },
        { label: isToday(evening) ? "This evening" : "Tomorrow evening", time: evening.getTime() },
    ];
}
