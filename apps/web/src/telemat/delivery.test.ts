/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, it, expect, vi } from "vitest";
import { type MatrixClient, MatrixEvent, type Room, RoomEvent, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { delivery } from "./delivery";

const ME = "@me:example.org";
const BOT = "@whatsappbot:example.org";
const ROOM = "!a:example.org";

const message = (event_id: string, sender: string, content: object): MatrixEvent =>
    new MatrixEvent({ event_id, sender, room_id: ROOM, type: "m.room.message", content });

const notice = (target: string, body: string, sender = BOT): MatrixEvent =>
    message(`$notice-${target}`, sender, {
        "msgtype": "m.notice",
        body,
        "m.relates_to": { "m.in_reply_to": { event_id: target } },
    });

describe("delivery", () => {
    let events: MatrixEvent[];
    let room: Room;
    let client: MatrixClient;

    beforeEach(() => {
        events = [];
        const bridge = new MatrixEvent({
            type: "m.bridge",
            state_key: "x",
            content: { bridgebot: BOT, protocol: { id: "whatsapp", displayname: "WhatsApp" } },
        });
        room = {
            roomId: ROOM,
            currentState: { getStateEvents: () => [bridge] },
            getLiveTimeline: () => ({ getEvents: () => events }),
            findEventById: (id: string) => events.find((e) => e.getId() === id),
        } as unknown as Room;
        client = Object.assign(new TypedEventEmitter(), {
            getUserId: () => ME,
            getRooms: () => [room],
            getRoom: () => room,
            makeTxnId: () => "t",
            sendMessage: vi.fn().mockResolvedValue({}),
            redactEvent: vi.fn().mockResolvedValue({}),
            cancelPendingEvent: vi.fn(),
        }) as unknown as MatrixClient;
        delivery.start(client);
    });

    const add = (event: MatrixEvent): MatrixEvent => {
        events.push(event);
        client.emit(RoomEvent.Timeline, event, room, false, false, {} as never);
        return event;
    };

    it("shows the bridge's notice on the message", () => {
        const mine = add(message("$1", ME, { msgtype: "m.text", body: "Hi" }));
        const said = add(notice("$1", "⚠️ Your message was not bridged: not logged in"));
        expect(delivery.failureOf(mine)).toEqual({
            network: "WhatsApp",
            isCertain: true,
            reason: "not logged in",
            canRetry: true,
        });
        expect(delivery.isHidden(said)).toBe(true);
        expect(delivery.isHidden(mine)).toBe(false);
    });

    it("doesn't offer to retry what can't work, and says when it isn't sure", () => {
        const a = add(message("$1", ME, { msgtype: "m.text", body: "Hi" }));
        const b = add(message("$2", ME, { msgtype: "m.text", body: "Hi" }));
        add(notice("$1", "⚠️ Your message was not bridged: unsupported message type"));
        add(notice("$2", "⚠️ Your message may not have been bridged: timed out"));
        expect(delivery.failureOf(a)?.canRetry).toBe(false);
        expect(delivery.failureOf(b)).toMatchObject({ isCertain: false, canRetry: true });
    });

    it("believes only the bridge", () => {
        const mine = add(message("$1", ME, { msgtype: "m.text", body: "Hi" }));
        const said = add(notice("$1", "⚠️ Your message was not bridged: x", "@other:example.org"));
        expect(delivery.failureOf(mine)).toBeUndefined();
        expect(delivery.isHidden(said)).toBe(false);
    });

    it("keeps a notice whose message isn't loaded", () => {
        expect(delivery.isHidden(add(notice("$old", "⚠️ Your message was not bridged: x")))).toBe(false);
    });

    it("sends a copy and removes the message, once also when removing it fails", async () => {
        const mine = add(message("$1", ME, { msgtype: "m.text", body: "Hi" }));
        add(notice("$1", "⚠️ Your message was not bridged: x"));
        vi.mocked(client.redactEvent).mockRejectedValueOnce(new Error("offline"));
        await delivery.retry(mine);
        await delivery.retry(mine);
        expect(client.sendMessage).toHaveBeenCalledTimes(1);
        expect(client.redactEvent).toHaveBeenCalledTimes(2);
    });

    it("leaves nothing behind when the copy can't be sent", async () => {
        const mine = add(message("$1", ME, { msgtype: "m.text", body: "Hi" }));
        add(notice("$1", "⚠️ Your message was not bridged: x"));
        const copy = message(`~${ROOM}:t`, ME, { msgtype: "m.text", body: "Hi" });
        events.push(copy);
        vi.mocked(client.sendMessage).mockRejectedValueOnce(new Error("offline"));
        await delivery.retry(mine);
        expect(client.cancelPendingEvent).toHaveBeenCalledWith(copy);
        expect(client.redactEvent).not.toHaveBeenCalled();
        expect(delivery.isRetrying(mine)).toBe(false);
    });
});
