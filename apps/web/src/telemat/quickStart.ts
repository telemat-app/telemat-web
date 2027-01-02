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
    type ISyncResponse,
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
// The last is the old name of m.bridge, with the same in it.
const UNUSED_STATE = ["com.beeper.room_features", "com.beeper.disappearing_timer", "uk.half-shot.bridge"];

// Chats saved on this device longer ago than this are brought up to date in the same way. That may have been long ago, or
// a bridge may have brought in a thousand chats since: then catching up takes minutes, and a phone doesn't get so long.
const OLD_AFTER_MS = 3 * 60 * 1000;
// How long the saved chats are kept waiting for the recent ones, which are mostly there before the app is.
const RECENT_WAIT_MS = 2500;
// How many chats the app takes in at once, and how long it then leaves for the user, next to how long that took.
const ROOMS_AT_ONCE = 15;
const PAUSE_SHARE = 0.5;
const MIN_PAUSE_MS = 20;
const MAX_PAUSE_MS = 300;
const SYNCED_AT_KEY = "telemat_synced_at";
const SYNCED_AT_EVERY_MS = 30 * 1000;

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

type StateEvents = NonNullable<IJoinedRoom["state"]>["events"];

/** The state of a saved room after its last message. */
function lastState(room: IJoinedRoom): StateEvents {
    const inTimeline = room.timeline.events.filter((event) => "state_key" in event) as StateEvents;
    return room.state_after?.events ?? [...(room.state?.events ?? []), ...inTimeline];
}

/** Each event once, the later ones in place of the earlier of the same kind. */
function latestOfEach<T extends { type: string; state_key?: string }>(events: T[]): T[] {
    return [...new Map(events.map((event) => [`${event.type}\n${event.state_key ?? ""}`, event])).values()];
}

/** The chats saved on this device with the recent ones as they are now. */
export function withRecentChats(saved: ISavedSync, recent: ISavedSync): ISavedSync {
    const join = { ...saved.roomsData.join };
    const invite = { ...saved.roomsData.invite, ...recent.roomsData.invite };
    for (const [roomId, room] of Object.entries(recent.roomsData.join)) {
        const before = join[roomId];
        delete invite[roomId];
        join[roomId] = before
            ? {
                  ...before,
                  ...room,
                  state: { events: [] },
                  state_after: { events: latestOfEach([...lastState(before), ...lastState(room)]) },
                  // Sliding sync says nothing of the kinds that are empty.
                  account_data: room.account_data.events.length ? room.account_data : before.account_data,
                  ephemeral: room.ephemeral.events.length ? room.ephemeral : before.ephemeral,
              }
            : room;
    }
    return {
        nextBatch: saved.nextBatch,
        roomsData: { ...saved.roomsData, invite, join },
        accountData: latestOfEach([...saved.accountData, ...recent.accountData]),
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

let isCatchingUp = false;

/** Notes that this device is up to date, every now and then. */
function rememberSynced(client: MatrixClient): void {
    let notedAt = 0;
    client.on(ClientEvent.Sync, (state) => {
        if (state !== SyncState.Syncing || isCatchingUp || Date.now() - notedAt < SYNCED_AT_EVERY_MS) return;
        notedAt = Date.now();
        window.localStorage.setItem(SYNCED_AT_KEY, String(notedAt));
    });
}

const isSavedLongAgo = (): boolean =>
    Date.now() - Number(window.localStorage.getItem(SYNCED_AT_KEY) ?? 0) > OLD_AFTER_MS;

const lastMessageAt = (room: IJoinedRoom): number => room.timeline?.events.at(-1)?.origin_server_ts ?? 0;

/**
 * An answer with many chats as several with a few each, the newest chats first, for the app to stay usable while it takes
 * them in. Only the last one says how far that is: until then, it's as if nothing had come.
 */
export function inPortions(response: ISyncResponse, since: string): ISyncResponse[] {
    const { join = {}, leave = {}, ...rest } = response.rooms ?? {};
    const joined = Object.entries(join).sort(([, a], [, b]) => lastMessageAt(b) - lastMessageAt(a));
    const left = Object.entries(leave);
    const count = Math.ceil(Math.max(joined.length, left.length) / ROOMS_AT_ONCE);
    if (count <= 1) return [response];
    return Array.from({ length: count }, (_, i): ISyncResponse => {
        const portion = <T>(rooms: [string, T][]): Record<string, T> =>
            Object.fromEntries(rooms.slice(i * ROOMS_AT_ONCE, (i + 1) * ROOMS_AT_ONCE));
        const rooms = { join: portion(joined), leave: portion(left) };
        // What isn't about one chat comes first: who's who, the keys.
        return {
            ...(i === 0 ? response : {}),
            next_batch: i === count - 1 ? response.next_batch : since,
            rooms: (i === 0 ? { ...rest, ...rooms } : { invite: {}, knock: {}, ...rooms }) as IRooms,
            // For the js-sdk (see its patch) not to pause on top of ours.
            telemat_portion: i,
        } as unknown as ISyncResponse;
    });
}

/** The full sync, or the first one after a long while, asks for less, may take its time, and is taken in by portions. */
function lightenFirstSync(client: MatrixClient): void {
    let isFirst = true;
    isCatchingUp = true;
    let portions: ISyncResponse[] = [];
    let givenAt = 0;
    const authedRequest = client.http.authedRequest.bind(client.http);
    client.http.authedRequest = (async (method, path, queryParams, body, opts) => {
        if (path !== "/sync" || method !== Method.Get) return authedRequest(method, path, queryParams, body, opts);
        const next = portions.shift();
        if (next) {
            const took = performance.now() - givenAt;
            const pause = Math.min(Math.max(took * PAUSE_SHARE, MIN_PAUSE_MS), MAX_PAUSE_MS);
            await new Promise((resolve) => setTimeout(resolve, pause));
            givenAt = performance.now();
            return next;
        }
        if (!isFirst && queryParams?.since) return authedRequest(method, path, queryParams, body, opts);
        const response = await authedRequest<ISyncResponse>(
            method,
            path,
            { ...queryParams, filter: lighterFilter(queryParams?.filter) },
            body,
            { ...opts, localTimeoutMs: FULL_SYNC_TIMEOUT_MS },
        );
        const [first, ...others] = inPortions(response, (queryParams?.since as string) ?? QUICK_TOKEN);
        portions = others;
        givenAt = performance.now();
        return first;
    }) as typeof client.http.authedRequest;

    // Halfway there's nothing to save: it goes on from where it was before.
    const wantsSave = client.store.wantsSave.bind(client.store);
    client.store.wantsSave = () => portions.length === 0 && wantsSave();

    const onSync = (state: SyncState): void => {
        // "Syncing" is said only after a real sync, "Prepared" also after what was saved or the quick part.
        if (state === SyncState.Syncing ? portions.length > 0 : state !== SyncState.Stopped) return;
        isFirst = isCatchingUp = false;
        client.off(ClientEvent.Sync, onSync);
        setLoading(false);
        // Otherwise it's saved within five minutes, before which a phone may have closed the app, to start all over.
        if (state === SyncState.Syncing) void client.store.save(true);
    };
    client.on(ClientEvent.Sync, onSync);
}

/** To be called before the client is started; does nothing when the chats saved on this device are from just now. */
export async function installQuickStart(client: MatrixClient): Promise<void> {
    setLoading(false);
    const store = client.store;
    if (client.isGuest()) return;
    rememberSynced(client);
    const isSaved = Boolean(await store.getSavedSyncToken());
    if (isSaved && !isSavedLongAgo()) return;

    lightenFirstSync(client);
    const recentChats = fetchRecentChats(client, roomToOpen());
    if (isSaved) {
        const getSavedSync = store.getSavedSync.bind(store);
        store.getSavedSync = async () => {
            const [saved, recent] = await Promise.all([
                getSavedSync(),
                Promise.race([recentChats, new Promise<null>((resolve) => setTimeout(resolve, RECENT_WAIT_MS, null))]),
            ]);
            return saved && recent ? withRecentChats(saved, recent) : saved;
        };
        return;
    }

    const loaded = recentChats.then((savedSync) => {
        if (savedSync) setLoading(true);
        return savedSync;
    });
    store.getSavedSync = () => loaded;
    // The full sync is asked for once this is answered: the recent chats go first.
    store.getSavedSyncToken = async () => {
        await loaded;
        return null;
    };
    const setSyncToken = store.setSyncToken.bind(store);
    store.setSyncToken = (token) => {
        if (token !== QUICK_TOKEN) setSyncToken(token);
    };
}
