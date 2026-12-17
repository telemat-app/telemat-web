/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach } from "vitest";
import { EventType, type MatrixClient, MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { reactionNotificationText, telematPushActions } from "./notifications";
import * as RoomNotifs from "../RoomNotifs";

const ME = "@me:example.org";
const THEM = "@them:example.org";
const ROOM_ID = "!room:example.org";
const NOTIFY = { notify: true, tweaks: { sound: "default" } };

describe("Telemat's notification rules", () => {
    let client: MatrixClient;
    let room: Room;
    let mine: MatrixEvent;
    let theirs: MatrixEvent;

    let count = 0;
    const event = (type: string, sender: string, content: object): MatrixEvent =>
        new MatrixEvent({ type, sender, content, room_id: ROOM_ID, event_id: `$${++count}` });
    const reaction = (to: MatrixEvent, key = "👍"): MatrixEvent =>
        event(EventType.Reaction, THEM, { "m.relates_to": { rel_type: "m.annotation", event_id: to.getId(), key } });

    beforeEach(() => {
        client = {
            getUserId: () => ME,
            pushRules: {
                global: {
                    override: [
                        { rule_id: "org.interferolog.reaction_to_own", enabled: true, default: false, actions: [] },
                    ],
                },
            },
        } as unknown as MatrixClient;
        mine = event(EventType.RoomMessage, ME, { msgtype: "m.text", body: "See you there" });
        theirs = event(EventType.RoomMessage, THEM, { msgtype: "m.text", body: "Hello" });
        room = {
            roomId: ROOM_ID,
            tags: {},
            findEventById: (id: string) => [mine, theirs].find((e) => e.getId() === id),
        } as unknown as Room;
        vi.spyOn(RoomNotifs, "getRoomNotifsState").mockReturnValue(RoomNotifs.RoomNotifState.AllMessages);
    });

    it("notifies of a reaction to the user's own message", () => {
        expect(telematPushActions(client, room, reaction(mine), null)).toEqual(NOTIFY);
        expect(reactionNotificationText(client, room, reaction(mine, "❤️"))).toBe("Reacted ❤️ to: See you there");
    });

    it("doesn't notify of a reaction to someone else's message", () => {
        expect(telematPushActions(client, room, reaction(theirs), null)).toBeNull();
    });

    it("doesn't notify of reactions when the push rule is off or the chat is muted", () => {
        client.pushRules!.global.override![0].enabled = false;
        expect(telematPushActions(client, room, reaction(mine), null)).toBeNull();
        client.pushRules!.global.override![0].enabled = true;
        vi.spyOn(RoomNotifs, "getRoomNotifsState").mockReturnValue(RoomNotifs.RoomNotifState.Mute);
        expect(telematPushActions(client, room, reaction(mine), null)).toBeNull();
    });

    it("keeps archived chats quiet, but lets calls and invites ring", () => {
        room.tags = { "m.lowpriority": {} };
        expect(telematPushActions(client, room, theirs, NOTIFY)).toBeNull();
        expect(telematPushActions(client, room, reaction(mine), null)).toBeNull();
        const call = event(EventType.CallInvite, THEM, {});
        expect(telematPushActions(client, room, call, NOTIFY)).toEqual(NOTIFY);
    });

    it("leaves other chats' messages to the homeserver's rules", () => {
        expect(telematPushActions(client, room, theirs, NOTIFY)).toEqual(NOTIFY);
        expect(telematPushActions(client, room, theirs, null)).toBeNull();
    });
});
