/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useSyncExternalStore } from "react";
import {
    ClientEvent,
    type IJoinedRoom,
    type IRooms,
    type MatrixClient,
    Method,
    SyncState,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { type ISavedSync } from "matrix-js-sdk/src/store";

/**
 * A quick first start. With many bridged chats the first sync is tens of megabytes, and nothing can be shown before all
 * of it is there. So the recent chats, and what the tabs need, are fetched first with one small sliding sync request and
 * given to the SDK as if they had been saved on this device; the full sync then runs in the background.
 */
const SLIDING_SYNC_PATH = "/_matrix/client/unstable/org.matrix.simplified_msc3575";
const RECENT_CHATS = 40;
const QUICK_TIMEOUT_MS = 20 * 1000;
// Marks the quick part: never sent to the server, so that the full sync starts from nothing.
const QUICK_TOKEN = "telemat_quick_start";

// The full sync: fewer messages per chat, the rest is fetched when a chat is opened, and as long as it takes.
const FULL_SYNC_MESSAGES = 6;
const FULL_SYNC_TIMEOUT_MS = 10 * 60 * 1000;
const UNUSED_STATE = ["com.beeper.room_features", "com.beeper.disappearing_timer"];

const ROOM_STATE = [
    ["m.room.member", "$LAZY"],
    ["m.room.member", "$ME"],
    ["m.room.create", ""],
    ["m.room.name", ""],
    ["m.room.avatar", ""],
    ["m.room.topic", ""],
    ["m.room.canonical_alias", ""],
    ["m.room.encryption", ""],
    ["m.room.power_levels", ""],
    ["m.room.join_rules", ""],
    ["m.room.history_visibility", ""],
    ["m.room.guest_access", ""],
    ["m.room.tombstone", ""],
    ["m.room.pinned_events", ""],
    ["m.bridge", "*"],
    ["uk.half-shot.bridge", "*"],
    ["m.space.child", "*"],
    ["m.space.parent", "*"],
    ["io.element.functional_members", ""],
    ["im.vector.modular.widgets", "*"],
    ["io.element.widgets.layout", ""],
    ["org.matrix.msc3401.call.member", "*"],
];

interface QuickRoom {
    required_state?: NonNullable<IJoinedRoom["state"]>["events"];
    invite_state?: NonNullable<IRooms["invite"][string]["invite_state"]>["events"];
    timeline?: IJoinedRoom["timeline"]["events"];
    prev_batch?: string;
    limited?: boolean;
    heroes?: { user_id: string; displayname?: string; avatar_url?: string }[];
    joined_count?: number;
    invited_count?: number;
    notification_count?: number;
    highlight_count?: number;
}

export interface QuickResponse {
    rooms?: Record<string, QuickRoom>;
    extensions?: {
        account_data?: {
            global?: ISavedSync["accountData"];
            rooms?: Record<string, IJoinedRoom["account_data"]["events"]>;
        };
        receipts?: { rooms?: Record<string, IJoinedRoom["ephemeral"]["events"][number]> };
    };
}

/** The sliding sync answer in the shape of a saved sync. */
export function toSavedSync(response: QuickResponse): ISavedSync {
    const rooms: IRooms = { invite: {}, join: {}, leave: {}, knock: {} };
    for (const [roomId, room] of Object.entries(response.rooms ?? {})) {
        if (room.invite_state) {
            rooms.invite[roomId] = { invite_state: { events: room.invite_state } };
            continue;
        }
        if (!room.required_state?.length) continue;

        const state = [...room.required_state];
        const heroes = room.heroes ?? [];
        // A chat without a name is called after its members, who may not be among those sent along.
        for (const hero of heroes) {
            if (state.some((ev) => ev.type === "m.room.member" && ev.state_key === hero.user_id)) continue;
            state.push({
                type: "m.room.member",
                state_key: hero.user_id,
                sender: hero.user_id,
                event_id: `$quick-start-${roomId}-${hero.user_id}`,
                origin_server_ts: 0,
                content: { membership: "join", displayname: hero.displayname, avatar_url: hero.avatar_url },
            } as (typeof state)[number]);
        }

        const receipts = response.extensions?.receipts?.rooms?.[roomId];
        rooms.join[roomId] = {
            summary: {
                "m.heroes": heroes.map((hero) => hero.user_id),
                "m.joined_member_count": room.joined_count,
                "m.invited_member_count": room.invited_count,
            },
            state: { events: [] },
            state_after: { events: state },
            timeline: {
                events: room.timeline ?? [],
                limited: room.limited,
                prev_batch: room.prev_batch ?? null,
            },
            ephemeral: { events: receipts ? [receipts] : [] },
            account_data: { events: response.extensions?.account_data?.rooms?.[roomId] ?? [] },
            unread_notifications: {
                notification_count: room.notification_count ?? 0,
                highlight_count: room.highlight_count ?? 0,
            },
        } as IJoinedRoom;
    }
    return {
        nextBatch: QUICK_TOKEN,
        roomsData: rooms,
        accountData: response.extensions?.account_data?.global ?? [],
    };
}

/** The filter of the full sync made lighter. */
export function lighterFilter(filter: unknown): string {
    const definition = typeof filter === "string" && filter.startsWith("{") ? JSON.parse(filter) : {};
    const room = definition.room ?? {};
    return JSON.stringify({
        ...definition,
        room: {
            ...room,
            timeline: { ...room.timeline, limit: FULL_SYNC_MESSAGES },
            state: {
                ...room.state,
                lazy_load_members: true,
                not_types: [...(room.state?.not_types ?? []), ...UNUSED_STATE],
            },
        },
    });
}

async function fetchRecentChats(client: MatrixClient, openRoomId?: string): Promise<ISavedSync | null> {
    const chat = { timeline_limit: 20, required_state: ROOM_STATE };
    try {
        const response = await client.http.authedRequest<QuickResponse>(
            Method.Post,
            "/sync",
            undefined,
            {
                conn_id: "telemat-quick-start",
                lists: {
                    chats: {
                        ...chat,
                        ranges: [[0, RECENT_CHATS - 1]],
                        filters: { not_room_types: ["m.space"] },
                    },
                    // Setting up a new device asks whether there are any encrypted chats.
                    encrypted: {
                        ...chat,
                        ranges: [[0, 2]],
                        filters: { is_encrypted: true, not_room_types: ["m.space"] },
                    },
                    // The tabs and communities are spaces, and need to know their chats.
                    spaces: {
                        ranges: [[0, 499]],
                        timeline_limit: 0,
                        required_state: ROOM_STATE,
                        filters: { room_types: ["m.space"] },
                    },
                },
                room_subscriptions: openRoomId ? { [openRoomId]: chat } : {},
                extensions: { account_data: { enabled: true }, receipts: { enabled: true } },
            } as never,
            { prefix: SLIDING_SYNC_PATH, localTimeoutMs: QUICK_TIMEOUT_MS },
        );
        const savedSync = toSavedSync(response);
        return Object.keys(savedSync.roomsData.join).length > 0 ? savedSync : null;
    } catch (e) {
        logger.warn("Telemat: no quick start, waiting for the full sync", e);
        return null;
    }
}

const listeners = new Set<() => void>();
let loading: PromiseWithResolvers<void> | undefined;

function setLoading(value: boolean): void {
    if (value === !!loading) return;
    if (value) {
        loading = Promise.withResolvers();
    } else {
        loading?.resolve();
        loading = undefined;
    }
    listeners.forEach((listener) => listener());
}

/** Resolves once all chats are known, for what must not take a chat still being loaded for a missing one. */
export async function allChatsLoaded(): Promise<void> {
    await loading?.promise;
}

/** Whether only the recent chats are there so far. */
export function useLoadingChats(): boolean {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => !!loading,
    );
}

/** The chat about to be opened: the one in the address, or the last one. */
function roomToOpen(): string | undefined {
    const inAddress = decodeURIComponent(window.location.hash).match(/^#\/room\/(![^/?]+)/)?.[1];
    return inAddress ?? window.localStorage.getItem("mx_last_room_id") ?? undefined;
}

/** To be called before the client is started; does nothing when the chats are already saved on this device. */
export async function installQuickStart(client: MatrixClient): Promise<void> {
    setLoading(false);
    const store = client.store;
    if (client.isGuest() || (await store.getSavedSyncToken())) return;

    const authedRequest = client.http.authedRequest.bind(client.http);
    client.http.authedRequest = ((method, path, queryParams, body, opts) => {
        if (path === "/sync" && method === Method.Get && !queryParams?.since) {
            queryParams = { ...queryParams, filter: lighterFilter(queryParams?.filter) };
            opts = { ...opts, localTimeoutMs: FULL_SYNC_TIMEOUT_MS };
        }
        return authedRequest(method, path, queryParams, body, opts);
    }) as typeof client.http.authedRequest;

    const recentChats = fetchRecentChats(client, roomToOpen()).then((savedSync) => {
        if (savedSync) setLoading(true);
        return savedSync;
    });
    store.getSavedSync = () => recentChats;
    // The full sync is asked for once this is answered: the recent chats go first.
    store.getSavedSyncToken = async () => {
        await recentChats;
        return null;
    };
    const setSyncToken = store.setSyncToken.bind(store);
    store.setSyncToken = (token) => {
        if (token !== QUICK_TOKEN) setSyncToken(token);
    };

    const onSync = (state: SyncState): void => {
        // "Syncing" is said only after a real sync, "Prepared" also after the quick part.
        if (state !== SyncState.Syncing && state !== SyncState.Stopped) return;
        client.off(ClientEvent.Sync, onSync);
        setLoading(false);
    };
    client.on(ClientEvent.Sync, onSync);
}
