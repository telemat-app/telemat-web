/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { type MatrixClient, type MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import { type Mocked, beforeEach, describe, expect, it, vi } from "vitest";
import { mkEvent, stubClient } from "test-utils";

import DMRoomMap from "../utils/DMRoomMap";
import { isBridgeBot, isHousekeeping } from "./housekeeping";

const BOT = "@whatsappbot:server";
const ANNA = "@whatsapp_49151:server";
const HOUR = 3_600_000;

describe("isHousekeeping", () => {
    let client: Mocked<MatrixClient>;
    let room: Room;

    const state = (type: string, user: string, content: object, skey = "", ts = 1000): MatrixEvent =>
        mkEvent({ event: true, type, user, room: "!a:server", content, skey, ts });
    const bridged = (topic?: string): Promise<void> =>
        room.addLiveEvents(
            [
                state("m.room.create", BOT, {}),
                state("m.bridge", BOT, { protocol: { id: "whatsapp" } }, "x"),
                ...(topic ? [state("m.room.topic", BOT, { topic })] : []),
            ],
            { addToState: true },
        );

    beforeEach(() => {
        client = vi.mocked(stubClient());
        DMRoomMap.makeShared(client);
        room = new Room("!a:server", client, client.getSafeUserId());
    });

    it("is all a bridge does in a private chat", async () => {
        await bridged("WhatsApp private chat · +4915112345678");
        expect(isHousekeeping(state("m.room.member", BOT, { membership: "invite" }, ANNA), room)).toBe(true);
        expect(isHousekeeping(state("m.room.member", ANNA, { membership: "join" }, ANNA, 9 * HOUR), room)).toBe(true);
    });

    it("is not someone joining or leaving a group later", async () => {
        await bridged();
        expect(isHousekeeping(state("m.room.name", BOT, { name: "Hiking" }), room)).toBe(true);
        expect(isHousekeeping(state("m.room.member", ANNA, { membership: "join" }, ANNA, 2000), room)).toBe(true);
        expect(isHousekeeping(state("m.room.member", ANNA, { membership: "join" }, ANNA, HOUR), room)).toBe(false);
        expect(isHousekeeping(state("m.room.member", ANNA, { membership: "leave" }, ANNA, HOUR), room)).toBe(false);
    });

    it("is nothing in a chat on Matrix", () => {
        expect(isHousekeeping(state("m.room.name", "@anna:server", { name: "Us" }), room)).toBe(false);
    });

    it("knows the bridges' bots", () => {
        expect(isBridgeBot(BOT)).toBe(true);
        expect(isBridgeBot(ANNA)).toBe(false);
        expect(isBridgeBot(undefined)).toBe(false);
    });
});
