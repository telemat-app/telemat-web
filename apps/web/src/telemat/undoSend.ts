/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    EventStatus,
    type ISendEventResponse,
    type MatrixClient,
    type MatrixEvent,
    type Room,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type SerializedPart } from "../editor/parts";
import { isBridged } from "./origin";
import { getTelematSettings } from "./settings";
import { snackbar } from "./snackbar";

export const UNDO_SEND_UPDATE_EVENT = "telemat.undo_send_update";

/** How long a message waits before it goes out. */
const HOLD_MS = 5000;

/** What was in the composer, as it stores its drafts (SendHistoryManager). */
export interface UndoneDraft {
    parts: SerializedPart[];
    replyEventId?: string;
}

interface Held {
    event: MatrixEvent;
    /** Lets it go out, or not when it was undone. */
    settle: (send: boolean) => void;
}

type SendEvent = (room: Room | null, event: MatrixEvent, ...rest: unknown[]) => Promise<ISendEventResponse>;

/**
 * Undo send: a message written in the composer waits a few seconds, shown in the chat with an "Undo", before it leaves
 * the device, since what's bridged can't always be taken back on the other messenger. Undoing it puts it back in the
 * composer. Nothing overtakes it: the next message sent, and leaving the page, let it go at once.
 */
class UndoSend extends TypedEventEmitter<typeof UNDO_SEND_UPDATE_EVENT, { [UNDO_SEND_UPDATE_EVENT]: () => void }> {
    private held = new Map<string, Held>();
    private drafts = new Map<string, { key: string; draft: UndoneDraft }>();
    private composers = new Map<string, (draft: UndoneDraft) => void>();
    /** By room, settled when its last message that was held, or waited for one that was, is out. */
    private sending = new Map<string, Promise<void>>();
    private client?: MatrixClient;

    public start(client: MatrixClient): void {
        if (this.client === client) return;
        const sender = client as unknown as { encryptAndSendEvent?: SendEvent };
        // The SDK's own, not part of its API: without it, everything goes at once.
        if (!sender.encryptAndSendEvent) return logger.warn("Telemat: messages can't be held to undo sending them");
        this.client = client;
        const send = sender.encryptAndSendEvent.bind(client);
        sender.encryptAndSendEvent = (room, event, ...rest) => {
            const isDelayed = typeof rest[0] === "number";
            if (isDelayed || !room || event.getType() !== "m.room.message") return send(room, event, ...rest);
            this.release();
            const before = this.sending.get(room.roomId);
            const txnId = event.getTxnId();
            const isHeld = !!txnId && this.drafts.has(txnId);
            if (!before && !isHeld) return send(room, event, ...rest);
            const sent = (async () => {
                if (isHeld && !(await this.hold(room, event, txnId))) return {} as ISendEventResponse;
                await before;
                return send(room, event, ...rest);
            })();
            const done: Promise<void> = sent
                .then(
                    () => {},
                    () => {},
                )
                .then(() => {
                    if (this.sending.get(room.roomId) === done) this.sending.delete(room.roomId);
                });
            this.sending.set(room.roomId, done);
            return sent;
        };
        document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && this.release());
        window.addEventListener("pagehide", this.release);
        window.addEventListener("beforeunload", (ev) => {
            if (!this.held.size) return;
            this.release();
            // It's still on its way out: the browser asks before the page is gone with it.
            ev.preventDefault();
        });
    }

    /**
     * Has the message about to be sent wait for a while, if the user wants that in this chat.
     * @param key - the composer it came from, by where it stores its draft
     * @returns the transaction ID to send it with; none when it's to go at once
     */
    public prepare(room: Room, key: string, draft: UndoneDraft): [txnId?: string] {
        if (this.client !== room.client) return [];
        const where = getTelematSettings().undo_send ?? "bridged";
        if (where === "off" || (where === "bridged" && !isBridged(room))) return [];
        const txnId = room.client.makeTxnId();
        this.drafts.set(txnId, { key, draft });
        return [txnId];
    }

    public isHeld(event: MatrixEvent): boolean {
        return this.held.has(event.getTxnId() ?? "");
    }

    /** Doesn't send it, and puts it back where it was written. */
    public undo(event: MatrixEvent): void {
        const txnId = event.getTxnId() ?? "";
        const from = this.drafts.get(txnId);
        this.held.get(txnId)?.settle(false);
        if (!from) return;
        const composer = this.composers.get(from.key);
        if (composer) return composer(from.draft);
        // The chat isn't open any more: it's there as the draft, before what was written since.
        let later: SerializedPart[] = [];
        try {
            later = JSON.parse(localStorage.getItem(from.key) ?? "{}").parts ?? [];
        } catch (e) {
            logger.warn("Couldn't read the draft", e);
        }
        localStorage.setItem(from.key, JSON.stringify({ ...from.draft, parts: joinParts(from.draft.parts, later) }));
    }

    /** The open composer which stores its draft under a key takes back what's undone, until the returned function is called. */
    public addComposer(key: string, takeBack: (draft: UndoneDraft) => void): () => void {
        this.composers.set(key, takeBack);
        return () => {
            if (this.composers.get(key) === takeBack) this.composers.delete(key);
        };
    }

    /** Lets everything that waits go out now. */
    private release = (): void => {
        for (const { settle } of [...this.held.values()]) settle(true);
    };

    private hold(room: Room, event: MatrixEvent, txnId: string): Promise<boolean> {
        return new Promise((resolve) => {
            const settle = (send: boolean): void => {
                clearTimeout(timer);
                this.held.delete(txnId);
                if (send) room.updatePendingEvent(event, EventStatus.SENDING);
                else this.client!.cancelPendingEvent(event);
                resolve(send);
                this.drafts.delete(txnId);
                this.emit(UNDO_SEND_UPDATE_EVENT);
            };
            const timer = setTimeout(() => settle(true), HOLD_MS);
            this.held.set(txnId, { event, settle });
            // Else it's over the message and its "Undo".
            if (snackbar.current) snackbar.dismiss(snackbar.current);
            room.updatePendingEvent(event, EventStatus.QUEUED);
            this.emit(UNDO_SEND_UPDATE_EVENT);
        });
    }
}

/** What was undone, then what was written since, on a line of its own. */
export function joinParts(undone: SerializedPart[], later: SerializedPart[]): SerializedPart[] {
    return later.length ? [...undone, { type: "newline", text: "\n" } as SerializedPart, ...later] : undone;
}

export const undoSend = new UndoSend();
