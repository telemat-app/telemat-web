/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "events";
import { EventType, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import type SpaceStore from "../stores/spaces/SpaceStore";
import { UPDATE_TOP_LEVEL_SPACES } from "../stores/spaces";
import { type Filter, type FilterKey, type MultiKeyFilter } from "../stores/room-list-v3/skip-list/filters";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";

// The topic of the personal space each mautrix bridge creates for its user, e.g. "Your Telegram bridged chats - name".
const BRIDGE_SPACE_TOPIC = /^Your (.+?) bridged chats(?: - (.+))?/;

/** The inbox of the rooms that aren't bridged. */
export const MATRIX_INBOX = "matrix";
/** Every room: no inbox filter. */
export const ALL_INBOX = "all";

const INBOX_FILTER_PREFIX = "telemat.inbox:";
/** The room list filter key of an inbox, a network name or {@link MATRIX_INBOX}. */
export const inboxFilterKey = (inbox: string): FilterKey => INBOX_FILTER_PREFIX + inbox;

/** Rooms that aren't archived (tagged low priority), which the room list shows unless archived chats are asked for. */
export const NOT_ARCHIVED_FILTER: FilterKey = "telemat.not_archived";

export const INBOXES_UPDATE_EVENT = "telemat.inboxes_update";

/**
 * Splits the rooms by messenger, like Telemat for Android: a bridged room is found from the bridge's personal space,
 * which every mautrix bridge (Telegram, WhatsApp, Signal, Messenger...) fills with the rooms it bridges for the user.
 */
export class BridgeInboxes extends EventEmitter {
    /** The bridged networks, sorted. Several accounts on one network each get an inbox, named after the account. */
    public networks: string[] = [];
    private networkByRoomId = new Map<string, string>();
    private bridgeSpaceIds: string[] = [];

    public constructor(
        private readonly getClient: () => MatrixClient | null,
        private readonly spaceStore: SpaceStore,
    ) {
        super();
        this.spaceStore.on(UPDATE_TOP_LEVEL_SPACES, this.update);
    }

    public destroy(): void {
        this.spaceStore.off(UPDATE_TOP_LEVEL_SPACES, this.update);
        this.bridgeSpaceIds.forEach((id) => this.spaceStore.off(id, this.update));
    }

    /** The inbox of a room: its network, or {@link MATRIX_INBOX}. */
    public inboxOf(roomId: string): string {
        return this.networkByRoomId.get(roomId) ?? MATRIX_INBOX;
    }

    /** Whether a room is bridged. */
    public isBridged(roomId: string): boolean {
        return this.networkByRoomId.has(roomId);
    }

    /** Works the inboxes out again from the bridge spaces; emits {@link INBOXES_UPDATE_EVENT} when they change. */
    public update = (): void => {
        const client = this.getClient();
        if (!client) return;
        const logins: { network: string; account: string; spaceId: string }[] = [];
        for (const room of client.getVisibleRooms()) {
            if (!room.isSpaceRoom()) continue;
            const topic = room.currentState.getStateEvents(EventType.RoomTopic, "")?.getContent()?.topic;
            const match = typeof topic === "string" ? BRIDGE_SPACE_TOPIC.exec(topic) : null;
            if (match) logins.push({ network: match[1], account: match[2] ?? "", spaceId: room.roomId });
        }
        const accountsByNetwork = new Map<string, Set<string>>();
        logins.forEach(({ network, account }) => {
            if (!accountsByNetwork.has(network)) accountsByNetwork.set(network, new Set());
            accountsByNetwork.get(network)!.add(account);
        });
        const networkByRoomId = new Map<string, string>();
        for (const { network, account, spaceId } of logins) {
            const name = accountsByNetwork.get(network)!.size > 1 && account ? `${network} · ${account}` : network;
            this.spaceStore.getSpaceFilteredRoomIds(spaceId).forEach((roomId) => networkByRoomId.set(roomId, name));
        }
        const networks = [...new Set(networkByRoomId.values())].sort();

        // Bridges add rooms to their spaces as they bridge them: follow each space.
        this.bridgeSpaceIds.forEach((id) => this.spaceStore.off(id, this.update));
        this.bridgeSpaceIds = logins.map((l) => l.spaceId);
        this.bridgeSpaceIds.forEach((id) => this.spaceStore.on(id, this.update));

        const changed =
            networks.join("\n") !== this.networks.join("\n") ||
            networkByRoomId.size !== this.networkByRoomId.size ||
            [...networkByRoomId].some(([roomId, network]) => this.networkByRoomId.get(roomId) !== network);
        if (!changed) return;
        this.networks = networks;
        this.networkByRoomId = networkByRoomId;
        this.emit(INBOXES_UPDATE_EVENT);
    };
}

/** Puts each room in its inbox, for the room list to filter by inbox. */
export class InboxFilter implements MultiKeyFilter {
    public constructor(private readonly inboxes: BridgeInboxes) {}

    public keyFor(room: Room): FilterKey | undefined {
        return inboxFilterKey(this.inboxes.inboxOf(room.roomId));
    }
}

/** Archived chats, which the bridges tag low priority, stay out of the room list like in WhatsApp's archive. */
export class NotArchivedFilter implements Filter {
    public matches(room: Room): boolean {
        return !room.tags[DefaultTagID.LowPriority];
    }

    public get key(): FilterKey {
        return NOT_ARCHIVED_FILTER;
    }
}

const SELECTED_INBOX_KEY = "telemat.selected_inbox";

/** The inbox picked last, kept per browser. */
export function getSelectedInbox(): string {
    try {
        return localStorage.getItem(SELECTED_INBOX_KEY) ?? ALL_INBOX;
    } catch {
        return ALL_INBOX;
    }
}

export function setSelectedInbox(inbox: string): void {
    try {
        localStorage.setItem(SELECTED_INBOX_KEY, inbox);
    } catch {
        // Not kept: the room list still shows the inbox for now.
    }
}
