/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { ClientEvent, type MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import { type Mocked, beforeEach, describe, expect, it, vi } from "vitest";
import { mkEvent, stubClient } from "test-utils";

import { chatNames } from "./chatNames";

describe("chatNames", () => {
    let client: Mocked<MatrixClient>;
    let room: Room;

    const settings = (chat_names: Record<string, string>): void => {
        const event = new MatrixEvent({ type: "app.telemat.settings", content: { chat_names } });
        client.emit(ClientEvent.AccountData, event);
    };

    beforeEach(async () => {
        client = vi.mocked(stubClient());
        room = new Room("!a:server", client, client.getSafeUserId());
        await room.addLiveEvents(
            [
                mkEvent({
                    event: true,
                    type: "m.room.name",
                    room: room.roomId,
                    user: "@a:b",
                    content: { name: "Anna Berg" },
                    skey: "",
                }),
            ],
            { addToState: true },
        );
        room.recalculate();
        client.getRoom.mockReturnValue(room);
        chatNames.start(client);
    });

    it("names a chat, and still knows what it's called", () => {
        expect(room.name).toBe("Anna Berg");
        settings({ "!a:server": "Mum" });
        expect(room.name).toBe("Mum");
        expect(chatNames.of(room)).toBe("Mum");
        expect(chatNames.realNameOf(room)).toBe("Anna Berg");
        settings({});
        expect(room.name).toBe("Anna Berg");
    });
});
