/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientEvent, type MatrixClient, SyncState } from "matrix-js-sdk/src/matrix";

import {
    allChatsLoaded,
    inPortions,
    installQuickStart,
    lighterFilter,
    toSavedSync,
    withRecentChats,
} from "./quickStart";

const state = (type: string, stateKey = ""): never =>
    ({ type, state_key: stateKey, content: {}, sender: "@a:x", event_id: "$" + type, origin_server_ts: 1 }) as never;

const RESPONSE = {
    rooms: {
        "!chat:x": {
            required_state: [state("m.room.create"), state("m.room.member", "@me:x")],
            timeline: [{ type: "m.room.message" } as never],
            prev_batch: "older",
            limited: true,
            heroes: [{ user_id: "@anna:x", displayname: "Anna" }],
            joined_count: 2,
            notification_count: 3,
        },
        "!invite:x": { invite_state: [state("m.room.name")] },
        "!nothing:x": {},
    },
    extensions: {
        account_data: {
            global: [{ type: "m.direct", content: {} }],
            rooms: { "!chat:x": [{ type: "m.tag", content: {} }] },
        },
        receipts: { rooms: { "!chat:x": { type: "m.receipt", content: {} } } },
    },
};

function fakeClient(answer: () => Promise<unknown>, token: string | null = null) {
    const authedRequest = vi.fn().mockImplementation(answer);
    const setSyncToken = vi.fn();
    const save = vi.fn(async () => {});
    const handlers = new Set<(state: SyncState) => void>();
    const client = {
        isGuest: () => false,
        http: { authedRequest },
        store: {
            getSavedSyncToken: async () => token,
            getSavedSync: async () => null,
            setSyncToken,
            save,
            wantsSave: () => true,
        },
        on: (_: ClientEvent, handler: (state: SyncState) => void) => handlers.add(handler),
        off: (_: ClientEvent, handler: (state: SyncState) => void) => handlers.delete(handler),
    } as unknown as MatrixClient;
    const sync = (syncState: SyncState): void => handlers.forEach((handler) => handler(syncState));
    return { client, authedRequest, setSyncToken, save, sync };
}

describe("quickStart", () => {
    afterEach(() => window.localStorage.clear());

    it("turns the sliding sync answer into a saved sync", () => {
        const saved = toSavedSync(RESPONSE as never);
        const chat = saved.roomsData.join["!chat:x"];
        expect(Object.keys(saved.roomsData.join)).toEqual(["!chat:x"]);
        expect(chat.timeline).toEqual({ events: [{ type: "m.room.message" }], limited: true, prev_batch: "older" });
        expect(chat.state_after!.events.at(-1)).toMatchObject({
            type: "m.room.member",
            state_key: "@anna:x",
            content: { membership: "join", displayname: "Anna" },
        });
        expect(chat.summary["m.heroes"]).toEqual(["@anna:x"]);
        expect(chat.unread_notifications.notification_count).toBe(3);
        expect(chat.ephemeral.events).toHaveLength(1);
        expect(chat.account_data.events).toHaveLength(1);
        expect(Object.keys(saved.roomsData.invite)).toEqual(["!invite:x"]);
        expect(saved.accountData).toHaveLength(1);
    });

    it("keeps the rest of the filter when making it lighter", () => {
        const filter = JSON.parse(
            lighterFilter('{"room":{"timeline":{"limit":20,"x":1},"state":{"not_types":["a"]}}}'),
        );
        expect(filter.room.timeline).toEqual({ limit: 6, x: 1 });
        expect(filter.room.state.not_types).toContain("a");
        expect(filter.room.state.lazy_load_members).toBe(true);
        expect(JSON.parse(lighterFilter("2")).room.timeline.limit).toBe(6);
    });

    it("gives the recent chats first, then waits for the full sync", async () => {
        const { client, authedRequest, setSyncToken, sync } = fakeClient(async () => RESPONSE);
        await installQuickStart(client);
        expect(await client.store.getSavedSyncToken()).toBeNull();
        const saved = await client.store.getSavedSync();
        client.store.setSyncToken(saved!.nextBatch);
        expect(setSyncToken).not.toHaveBeenCalled();
        client.store.setSyncToken("real");
        expect(setSyncToken).toHaveBeenCalledWith("real");

        let done = false;
        const all = allChatsLoaded().then(() => (done = true));
        sync(SyncState.Prepared);
        await Promise.resolve();
        expect(done).toBe(false);
        sync(SyncState.Syncing);
        await all;

        await client.http.authedRequest("GET" as never, "/sync", { filter: "2" }, undefined, { localTimeoutMs: 80000 });
        expect(authedRequest.mock.lastCall![2].filter).toContain('"limit":6');
        expect(authedRequest.mock.lastCall![4].localTimeoutMs).toBe(600000);
        await client.http.authedRequest("GET" as never, "/sync", { filter: "2", since: "s" });
        expect(authedRequest.mock.lastCall![2].filter).toBe("2");
    });

    it("falls back to the full sync when the quick part fails", async () => {
        const { client } = fakeClient(() => Promise.reject(new Error("no")));
        await installQuickStart(client);
        expect(await client.store.getSavedSync()).toBeNull();
        await allChatsLoaded();
    });

    it("leaves a device which was up to date just now alone", async () => {
        window.localStorage.setItem("telemat_synced_at", String(Date.now() - 1000));
        const { client, authedRequest } = fakeClient(async () => RESPONSE, "token");
        await installQuickStart(client);
        expect(await client.store.getSavedSyncToken()).toBe("token");
        expect(authedRequest).not.toHaveBeenCalled();
    });

    it("brings what was saved long ago up to date with the recent chats, and saves as soon as it has caught up", async () => {
        const { client, authedRequest, sync, save } = fakeClient(async () => RESPONSE, "token");
        const old = { nextBatch: "token", roomsData: { join: {}, invite: {}, leave: {}, knock: {} }, accountData: [] };
        client.store.getSavedSync = async () => old as never;
        await installQuickStart(client);
        const saved = await client.store.getSavedSync();
        expect(saved!.nextBatch).toBe("token");
        expect(Object.keys(saved!.roomsData.join)).toEqual(["!chat:x"]);
        expect(await client.store.getSavedSyncToken()).toBe("token");

        sync(SyncState.Prepared);
        await client.http.authedRequest("GET" as never, "/sync", { filter: "2", since: "token" }, undefined, {});
        expect(authedRequest.mock.lastCall![2].filter).toContain('"limit":6');
        expect(authedRequest.mock.lastCall![4].localTimeoutMs).toBe(600000);
        expect(save).not.toHaveBeenCalled();
        sync(SyncState.Syncing);
        expect(save).toHaveBeenCalledWith(true);
        sync(SyncState.Syncing);
        expect(window.localStorage.getItem("telemat_synced_at")).not.toBeNull();
    });

    it("takes in many chats by portions, the newest first, and only the last says how far it is", () => {
        const room = (ts: number): object => ({ timeline: { events: [{ origin_server_ts: ts }] } });
        const join = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`!${i}:x`, room(i)]));
        const response = { next_batch: "new", to_device: { events: [] }, rooms: { join, invite: { "!i:x": {} } } };
        const portions = inPortions(response as never, "old");
        expect(portions.map((p) => p.next_batch)).toEqual(["old", "old", "new"]);
        expect(portions.map((p) => Object.keys(p.rooms.join).length)).toEqual([15, 15, 10]);
        expect(Object.keys(portions[0].rooms.join)[0]).toBe("!39:x");
        expect(portions.map((p) => "to_device" in p)).toEqual([true, false, false]);
        expect(portions.map((p) => Object.keys(p.rooms.invite).length)).toEqual([1, 0, 0]);
        expect(inPortions({ next_batch: "new" } as never, "old")).toEqual([{ next_batch: "new" }]);
    });

    it("saves only once all portions are in", async () => {
        const join = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`!${i}:x`, {}]));
        const answer = async (...args: unknown[]): Promise<unknown> =>
            args[0] === "GET" ? { next_batch: "new", rooms: { join } } : RESPONSE;
        const { client, authedRequest, sync, save } = fakeClient(answer as never, "token");
        await installQuickStart(client);
        authedRequest.mockClear();
        const request = (): Promise<any> => client.http.authedRequest("GET" as never, "/sync", { since: "token" });
        expect((await request()).next_batch).toBe("token");
        sync(SyncState.Syncing);
        expect(client.store.wantsSave()).toBe(false);
        expect(save).not.toHaveBeenCalled();
        expect((await request()).next_batch).toBe("new");
        sync(SyncState.Syncing);
        expect(save).toHaveBeenCalledWith(true);
        expect(authedRequest).toHaveBeenCalledTimes(1);
    });

    it("starts with what was saved when the recent chats can't be had", async () => {
        const { client } = fakeClient(() => Promise.reject(new Error("offline")), "token");
        const old = { nextBatch: "token", roomsData: { join: {}, invite: {}, leave: {}, knock: {} }, accountData: [] };
        client.store.getSavedSync = async () => old as never;
        await installQuickStart(client);
        expect(await client.store.getSavedSync()).toBe(old);
    });

    it("puts the recent chats over the saved ones", () => {
        const name = (body: string): object => ({ type: "m.room.name", state_key: "", content: { name: body } });
        const member = { type: "m.room.member", state_key: "@bob:x", content: { membership: "join" } };
        const room = (more: object): object => ({
            summary: {},
            state: { events: [] },
            timeline: { events: [], prev_batch: null },
            ephemeral: { events: [] },
            account_data: { events: [] },
            unread_notifications: {},
            ...more,
        });
        const pinned = { type: "m.tag", content: { tags: { "m.favourite": {} } } };
        const saved = {
            nextBatch: "s1",
            roomsData: {
                join: {
                    "!a:x": room({
                        state: { events: [member, name("Old")] },
                        timeline: { events: [{ ...name("Older"), event_id: "$1" }], prev_batch: "p" },
                        account_data: { events: [pinned] },
                    }),
                    "!b:x": room({}),
                },
                invite: { "!a:x": {} },
                leave: {},
                knock: {},
            },
            accountData: [
                { type: "m.direct", content: { old: [] } },
                { type: "kept", content: {} },
            ],
        };
        const recent = {
            nextBatch: "quick",
            roomsData: {
                join: {
                    "!a:x": room({
                        state_after: { events: [name("New")] },
                        timeline: { events: [{ type: "m.room.message" }], prev_batch: "q" },
                    }),
                },
                invite: { "!c:x": {} },
                leave: {},
                knock: {},
            },
            accountData: [{ type: "m.direct", content: { new: [] } }],
        };
        const merged = withRecentChats(saved as never, recent as never);
        expect(merged.nextBatch).toBe("s1");
        expect(Object.keys(merged.roomsData.join)).toEqual(["!a:x", "!b:x"]);
        expect(Object.keys(merged.roomsData.invite)).toEqual(["!c:x"]);
        const chat = merged.roomsData.join["!a:x"];
        expect(chat.state_after!.events).toEqual([member, name("New")]);
        expect(chat.timeline.events).toEqual([{ type: "m.room.message" }]);
        expect(chat.account_data.events).toEqual([pinned]);
        expect(merged.accountData).toEqual([
            { type: "m.direct", content: { new: [] } },
            { type: "kept", content: {} },
        ]);
    });
});
