/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { EventType, type IContent, type MatrixClient } from "matrix-js-sdk/src/matrix";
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
            this.messages = items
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
            this.emit(SCHEDULED_UPDATE_EVENT);
        } catch (e) {
            logger.warn("Couldn't list the scheduled messages", e);
        }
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

/** The text a scheduled message shows: its body, which an encrypted one doesn't show here. */
export function scheduledMessageText(message: ScheduledMessage): string {
    const body = message.content.body;
    return typeof body === "string" && body ? body : "Encrypted message";
}

export function formatSendAt(sendAt: number): string {
    const date = new Date(sendAt);
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    if (date.toDateString() === today.toDateString()) return `today at ${time}`;
    if (date.toDateString() === tomorrow.toDateString()) return `tomorrow at ${time}`;
    return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" })} at ${time}`;
}
