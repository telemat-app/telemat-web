/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import {
    EventType,
    type IContent,
    type MatrixClient,
    type MatrixEvent,
    MatrixEventEvent,
    MsgType,
    type Room,
    RoomEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type RoomMessageEventContent } from "../../@types/url-preview";
import { roomBridge } from "./bridgeLogin";
import { parseUndelivered } from "./bridgeNotices";
import { snackbar } from "./snackbar";

export const DELIVERY_UPDATE_EVENT = "telemat.delivery_update";

export interface DeliveryFailure {
    /** The messenger it didn't reach. */
    network: string;
    /** It surely isn't there; else nobody knows. */
    isCertain: boolean;
    /** What the bridge says about it. */
    reason: string;
    /** Sending it once more can help. */
    canRetry: boolean;
}

/**
 * The user's messages that a bridge couldn't pass on to the messenger. The bridge says so in a notice of its own, which
 * answers the message: it's shown on the message instead, with a way to send it again.
 */
class Delivery extends TypedEventEmitter<typeof DELIVERY_UPDATE_EVENT, { [DELIVERY_UPDATE_EVENT]: () => void }> {
    private failures = new Map<string, DeliveryFailure>();
    private retrying = new Set<string>();
    /** Sent again, though the one that didn't arrive couldn't be removed yet. */
    private resent = new Set<string>();
    private client?: MatrixClient;

    public start(client: MatrixClient): void {
        this.client?.off(RoomEvent.Timeline, this.onTimeline);
        this.client?.off(MatrixEventEvent.Decrypted, this.onDecrypted);
        this.client = client;
        this.failures.clear();
        this.retrying.clear();
        this.resent.clear();
        for (const room of client.getRooms()) {
            for (const event of room.getLiveTimeline().getEvents()) this.onTimeline(event, room);
        }
        client.on(RoomEvent.Timeline, this.onTimeline);
        client.on(MatrixEventEvent.Decrypted, this.onDecrypted);
    }

    private onDecrypted = (event: MatrixEvent): void => {
        this.onTimeline(event, this.client?.getRoom(event.getRoomId()) ?? undefined);
    };

    private onTimeline = (event: MatrixEvent, room?: Room): void => {
        const undelivered = room && undeliveredNotice(event, room);
        const messageId = event.replyEventId;
        if (!undelivered || !messageId) return;
        this.failures.set(messageId, undelivered);
        this.emit(DELIVERY_UPDATE_EVENT);
    };

    /** Why a message of the user's isn't on the messenger. */
    public failureOf(event: MatrixEvent): DeliveryFailure | undefined {
        return event.getSender() === this.client?.getUserId() ? this.failures.get(event.getId() ?? "") : undefined;
    }

    public isRetrying(event: MatrixEvent): boolean {
        return this.retrying.has(event.getId() ?? "");
    }

    /** Whether an event has nothing to show of its own: a notice shown on its message, or a message sent again. */
    public isHidden(event: MatrixEvent): boolean {
        if (event.isRedacted()) return !!this.failureOf(event);
        const { msgtype } = event.getContent();
        if (msgtype !== MsgType.Notice || !event.replyEventId || !this.failures.has(event.replyEventId)) return false;
        const room = this.client?.getRoom(event.getRoomId());
        return !!room?.findEventById(event.replyEventId) && !!undeliveredNotice(event, room);
    }

    /** Sends a message again, at the end of the chat, and removes the one that didn't arrive. */
    public async retry(event: MatrixEvent): Promise<void> {
        const client = this.client;
        const id = event.getId();
        if (!client || !id || this.retrying.has(id)) return;
        this.retrying.add(id);
        this.emit(DELIVERY_UPDATE_EVENT);
        try {
            if (!this.resent.has(id)) {
                await this.sendCopy(client, event);
                this.resent.add(id);
            }
            await client.redactEvent(event.getRoomId()!, id);
        } catch (e) {
            // The message stays as it was, to try once more.
            logger.warn("Telemat: couldn't send a message again", e);
            snackbar.show({ text: "That didn't work. Are you online?" });
        } finally {
            this.retrying.delete(id);
            this.emit(DELIVERY_UPDATE_EVENT);
        }
    }

    private async sendCopy(client: MatrixClient, event: MatrixEvent): Promise<void> {
        const roomId = event.getRoomId()!;
        const content: IContent = { ...event.getContent() };
        // An edited message's content lacks what it answers.
        const relatesTo = event.getOriginalContent()["m.relates_to"];
        if (relatesTo) content["m.relates_to"] = relatesTo;
        const txnId = client.makeTxnId();
        try {
            await client.sendMessage(roomId, event.threadRootId ?? null, content as RoomMessageEventContent, txnId);
        } catch (e) {
            const copy = client.getRoom(roomId)?.findEventById(`~${roomId}:${txnId}`);
            if (copy) client.cancelPendingEvent(copy);
            throw e;
        }
    }
}

// Trying again changes nothing about these.
const PERMANENT = /unsupported|not supported|not allowed|too (large|long)|not been configured/i;

function undeliveredNotice(event: MatrixEvent, room: Room): DeliveryFailure | undefined {
    if (event.getType() !== EventType.RoomMessage) return undefined;
    const undelivered = parseUndelivered(event.getContent());
    if (!undelivered) return undefined;
    const bridge = room.currentState
        .getStateEvents("m.bridge")
        .map((state) => state.getContent())
        .find((content) => content.bridgebot === event.getSender());
    // Anyone else could write the same.
    if (!bridge) return undefined;
    return {
        ...undelivered,
        network: roomBridge(bridge.protocol)?.name ?? "the messenger",
        canRetry: !PERMANENT.test(undelivered.reason),
    };
}

export const delivery = new Delivery();
