/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { ClientEvent, type IEvent, type MatrixClient, MatrixEvent, SyncState } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { authedFetch } from "./authedFetch";
import { getTelematSettings } from "./settings";

/** A deleted message, as the homeserver kept it for the user. */
export interface KeptMessage {
    /** What it said last, decrypted. */
    event: MatrixEvent;
    wasEdited: boolean;
    deletedBy: string;
    deletedAt: number;
}

interface KeptResponse {
    event: IEvent;
    edit: IEvent | null;
    deleted_by: string;
    deleted_at: number;
}

const endpoint = (client: MatrixClient, path = "deleted"): string =>
    `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/${path}`;

/**
 * Copies of the messages deleted in the user's chats, which the homeserver keeps for them alone if they want it
 * (telemat-server, keep_deleted.py).
 */
class DeletedMessages {
    /** Whether the homeserver can keep them at all. */
    public isSupported = false;
    /** Whether it does for the user, until they choose themselves (`keep_deleted` in the settings). */
    public isOnByDefault = false;

    /** Whether the user has copies, also if none are kept any more. */
    private hasCopies = false;

    /** Whether a deleted message may have a copy, so that seeing it is offered. */
    public get mayHaveCopies(): boolean {
        return this.isKeeping || (this.isSupported && this.hasCopies);
    }

    /** Whether a copy of what's deleted now is kept. */
    public get isKeeping(): boolean {
        return this.isSupported && (getTelematSettings().keep_deleted ?? this.isOnByDefault);
    }

    public async start(client: MatrixClient): Promise<void> {
        this.isSupported = false;
        if (await this.ask(client)) return;
        // Opened without a connection: once there is one.
        const onSync = async (state: SyncState): Promise<void> => {
            if (state !== SyncState.Syncing) return;
            client.off(ClientEvent.Sync, onSync);
            await this.ask(client);
        };
        client.on(ClientEvent.Sync, onSync);
    }

    /** @returns whether the homeserver answered. */
    private async ask(client: MatrixClient): Promise<boolean> {
        try {
            const response = await authedFetch(client, endpoint(client));
            if (!response.ok) return response.status < 500;
            const { on, has_copies: hasCopies } = await response.json();
            this.isOnByDefault = on === true;
            this.hasCopies = hasCopies !== false;
            this.isSupported = true;
            return true;
        } catch (e) {
            logger.warn("Couldn't ask whether deleted messages are kept", e);
            return false;
        }
    }

    /** The message as it was, or null if there's no copy. */
    public async get(client: MatrixClient, eventId: string): Promise<KeptMessage | null> {
        const url = `${endpoint(client)}?event_id=${encodeURIComponent(eventId)}`;
        const response = await authedFetch(client, url);
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`The server answered ${response.status}`);
        const kept: KeptResponse = await response.json();
        const event = await decrypted(client, kept.event);
        const edit = kept.edit && (await decrypted(client, kept.edit));
        const newContent = edit?.getContent()["m.new_content"];
        return {
            event: newContent ? withContent(event, newContent) : event,
            wasEdited: !!newContent,
            deletedBy: kept.deleted_by,
            deletedAt: kept.deleted_at,
        };
    }

    /** Deletes the copy of one message, or of all, for good. */
    public async erase(client: MatrixClient, eventId?: string): Promise<void> {
        const response = await authedFetch(client, endpoint(client, "deleted_erase"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(eventId ? { event_id: eventId } : { all: true }),
        });
        if (!response.ok) throw new Error(`The server answered ${response.status}`);
    }
}

async function decrypted(client: MatrixClient, raw: IEvent): Promise<MatrixEvent> {
    const event = new MatrixEvent(raw);
    await client.decryptEventIfNeeded(event);
    event.sender = client.getRoom(event.getRoomId())?.getMember(event.getSender()!) ?? null;
    return event;
}

/** The same message with another content, not encrypted. */
function withContent(event: MatrixEvent, content: IEvent["content"]): MatrixEvent {
    const changed = new MatrixEvent({ ...event.event, type: event.getType(), content });
    changed.sender = event.sender;
    return changed;
}

export const deletedMessages = new DeletedMessages();
