/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deletedMessages } from "./deletedMessages";

const client = {
    getHomeserverUrl: () => "https://hs/",
    getAccessToken: () => "token",
    getRoom: () => null,
    decryptEventIfNeeded: async () => {},
} as unknown as MatrixClient;

const answer = (status: number, body: unknown = {}): any =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => body }));

const message = (content: object): object => ({
    type: "m.room.message",
    event_id: "$1",
    room_id: "!r",
    sender: "@a:hs",
    origin_server_ts: 1,
    content,
});

describe("deletedMessages", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("aren't offered where the homeserver can't keep them", async () => {
        answer(404);
        await deletedMessages.start(client);
        expect(deletedMessages.isSupported).toBe(false);
        expect(deletedMessages.mayHaveCopies).toBe(false);
        answer(200, { on: false, has_copies: false });
        await deletedMessages.start(client);
        expect(deletedMessages.mayHaveCopies).toBe(false);
        answer(200, { on: false, has_copies: true });
        await deletedMessages.start(client);
        expect(deletedMessages.mayHaveCopies).toBe(true);
        answer(200, { on: true });
        await deletedMessages.start(client);
        expect(deletedMessages.isSupported).toBe(true);
        expect(deletedMessages.isOnByDefault).toBe(true);
    });

    it("show what they said last", async () => {
        const edit = message({ "body": "* new", "m.new_content": { body: "new" } });
        answer(200, { event: message({ body: "old" }), edit, deleted_by: "@b:hs", deleted_at: 5 });
        const kept = await deletedMessages.get(client, "$1");
        expect(fetch).toHaveBeenCalledWith(
            "https://hs/_synapse/client/telemat/deleted?event_id=%241",
            expect.anything(),
        );
        expect(kept!.event.getContent()).toEqual({ body: "new" });
        expect(kept).toMatchObject({ wasEdited: true, deletedBy: "@b:hs", deletedAt: 5 });
    });

    it("tell a missing copy from a failure", async () => {
        answer(404);
        expect(await deletedMessages.get(client, "$1")).toBeNull();
        answer(500);
        await expect(deletedMessages.get(client, "$1")).rejects.toThrow("500");
    });
});
