/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { EventType, type IContent, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type RoomMessageEventContent } from "../../@types/url-preview";

/** A message the homeserver sends later (MSC4140 delayed events), like Telegram's scheduled messages. */
export interface ScheduledMessage {
    delayId: string;
    roomId: string;
    content: IContent;
    /** When the homeserver sends it, in ms since the epoch. */
    sendAt: number;
}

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
            const messages = items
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
                }))
                .sort((a, b) => a.sendAt - b.sendAt);
            // One scheduled in an encrypted chat is encrypted already: the user's devices have its key, to show it.
            await Promise.all(
                messages.map(async (message) => {
                    if (!message.content.ciphertext) return;
                    message.content = (await decryptScheduled(client, message)) ?? message.content;
                }),
            );
            this.messages = messages;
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

    public async schedule(
        client: MatrixClient,
        roomId: string,
        threadId: string | null,
        content: RoomMessageEventContent,
        sendAt: number,
    ): Promise<void> {
        await client._unstable_sendDelayedEvent(
            roomId,
            Math.max(1000, sendAt - Date.now()),
            threadId,
            EventType.RoomMessage,
            content,
        );
        await this.refresh(client);
    }

    /**
     * Changes a scheduled message's text or time. The homeserver can't change one, so a new one is scheduled, then
     * the old one cancelled: the message is never lost, at worst it's there twice.
     */
    public async replace(client: MatrixClient, message: ScheduledMessage, body: string, sendAt: number): Promise<void> {
        const { format: _format, formatted_body: _formatted, ...rest } = message.content;
        const content = (
            body === message.content.body ? message.content : { ...rest, body }
        ) as RoomMessageEventContent;
        await client._unstable_sendDelayedEvent(
            message.roomId,
            Math.max(1000, sendAt - Date.now()),
            null,
            EventType.RoomMessage,
            content,
        );
        await this.cancel(client, message.delayId);
    }

    public async cancel(client: MatrixClient, delayId: string): Promise<void> {
        await client._unstable_cancelScheduledDelayedEvent(delayId);
        await this.refresh(client);
    }

    public async sendNow(client: MatrixClient, delayId: string): Promise<void> {
        await client._unstable_sendScheduledDelayedEvent(delayId);
        await this.refresh(client);
    }
}

export const scheduledMessages = new ScheduledMessages();

async function decryptScheduled(client: MatrixClient, message: ScheduledMessage): Promise<IContent | null> {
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
    return typeof message.content.body === "string" && !message.content.ciphertext;
}

/** The text a scheduled message shows: its body, which an encrypted one doesn't show here. */
export function scheduledMessageText(message: ScheduledMessage): string {
    const body = message.content.body;
    return typeof body === "string" && body ? body : "Encrypted message";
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
