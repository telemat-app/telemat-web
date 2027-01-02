/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    type MatrixClient,
    type ReceivedToDeviceMessage,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { drafts } from "./drafts";

/**
 * The drafts of the user's devices kept the same, the web's tabs and Telemat for Android alike: a changed draft goes,
 * end-to-end encrypted, to the user's other devices as a to-device message, and the newest one wins. The homeserver
 * only passes them on. Shared with Android (DefaultDraftSync): `{"room_id": ..., "text": ..., "ts": ...}`.
 */
const DRAFT_TYPE = "org.interferolog.draft";

// How long after the last change a draft is sent, so typing doesn't send every letter.
const SEND_DELAY_MS = 1200;
// Devices not seen for this long, e.g. closed tabs, aren't sent drafts.
const ACTIVE_DEVICE_MS = 14 * 24 * 3600 * 1000;
// Where the composer keeps a room's draft (SendMessageComposer's EDITOR_STATE_STORAGE_PREFIX).
const EDITOR_STATE_PREFIX = "mx_cider_state_";

export const DRAFT_UPDATE_EVENT = "telemat.draft_update";

/** A draft of a room from another device: the text before and the new one. */
export interface RemoteDraft {
    roomId: string;
    previousText: string;
    text: string;
}

type DraftSyncEventHandlerMap = { [DRAFT_UPDATE_EVENT]: (draft: RemoteDraft) => void };

/** The editor's parts of a plain text, as the composer stores them. */
function plainParts(text: string): { type: string; text: string }[] {
    const parts: { type: string; text: string }[] = [];
    text.split("\n").forEach((line, i) => {
        if (i > 0) parts.push({ type: "newline", text: "\n" });
        if (line) parts.push({ type: "plain", text: line });
    });
    return parts;
}

class DraftSync extends TypedEventEmitter<typeof DRAFT_UPDATE_EVENT, DraftSyncEventHandlerMap> {
    private client?: MatrixClient;
    private lastText = new Map<string, string>();
    private lastTs = new Map<string, number>();
    private pending = new Map<string, ReturnType<typeof setTimeout>>();
    private devices?: { at: number; ids: string[] };

    /** Starts taking in the drafts of the other devices, for the client's life. */
    public start(client: MatrixClient): void {
        this.client?.off(ClientEvent.ReceivedToDeviceMessage, this.onToDevice);
        this.client = client;
        client.on(ClientEvent.ReceivedToDeviceMessage, this.onToDevice);
    }

    /** The text the composer of a room starts with, so it isn't taken for a change to send. */
    public noteText(roomId: string, text: string): void {
        if (!this.lastText.has(roomId)) this.lastText.set(roomId, text);
    }

    /** The composer's text of a room changed: sent to the other devices a moment after the last change. */
    public publish(roomId: string, text: string): void {
        if (!this.client || this.lastText.get(roomId) === text) return;
        this.lastText.set(roomId, text);
        clearTimeout(this.pending.get(roomId));
        this.pending.set(
            roomId,
            setTimeout(() => {
                this.pending.delete(roomId);
                const ts = Date.now();
                this.lastTs.set(roomId, ts);
                void this.send({ room_id: roomId, text, ts });
            }, SEND_DELAY_MS),
        );
    }

    private async send(content: { room_id: string; text: string; ts: number }): Promise<void> {
        const client = this.client;
        const crypto = client?.getCrypto();
        if (!client || !crypto) return;
        try {
            const userId = client.getSafeUserId();
            const devices = (await this.otherDevices(client)).map((deviceId) => ({ userId, deviceId }));
            if (devices.length === 0) return;
            const batch = await crypto.encryptToDeviceMessages(DRAFT_TYPE, devices, content);
            await client.queueToDevice(batch);
        } catch (e) {
            logger.warn("Couldn't send the draft to the other devices", e);
        }
    }

    /** The user's other devices seen lately, which have keys to encrypt for. */
    private async otherDevices(client: MatrixClient): Promise<string[]> {
        if (this.devices && Date.now() - this.devices.at < 10 * 60 * 1000) return this.devices.ids;
        const userId = client.getSafeUserId();
        const known = (await client.getCrypto()!.getUserDeviceInfo([userId])).get(userId) ?? new Map();
        const { devices } = await client.getDevices();
        const ids = devices
            .filter((d) => d.device_id !== client.getDeviceId() && known.has(d.device_id))
            .filter((d) => (d.last_seen_ts ?? 0) > Date.now() - ACTIVE_DEVICE_MS)
            .map((d) => d.device_id);
        this.devices = { at: Date.now(), ids };
        return ids;
    }

    private onToDevice = ({ message, encryptionInfo }: ReceivedToDeviceMessage): void => {
        // Only drafts sent encrypted by the user's own devices.
        if (message.type !== DRAFT_TYPE || !encryptionInfo || encryptionInfo.sender !== this.client?.getUserId())
            return;
        const { room_id: roomId, text, ts } = message.content as { room_id?: unknown; text?: unknown; ts?: unknown };
        if (typeof roomId !== "string" || typeof text !== "string" || typeof ts !== "number") return;
        if (ts <= (this.lastTs.get(roomId) ?? 0)) return;
        this.lastTs.set(roomId, ts);
        const previousText = this.lastText.get(roomId) ?? "";
        this.lastText.set(roomId, text);
        clearTimeout(this.pending.get(roomId));
        this.pending.delete(roomId);
        // Kept as the room's draft, for when it's opened.
        try {
            if (text.trim()) {
                localStorage.setItem(EDITOR_STATE_PREFIX + roomId, JSON.stringify({ parts: plainParts(text) }));
            } else {
                localStorage.removeItem(EDITOR_STATE_PREFIX + roomId);
            }
        } catch (e) {
            logger.warn("Couldn't keep a draft", e);
        }
        drafts.settle(roomId, ts);
        this.emit(DRAFT_UPDATE_EVENT, { roomId, previousText, text });
    };
}

export const draftSync = new DraftSync();

export { plainParts as draftParts };
