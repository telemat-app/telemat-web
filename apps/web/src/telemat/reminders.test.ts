/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
    ClientEvent,
    type MatrixClient,
    MatrixEvent,
    type Room,
    RoomEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";

import DMRoomMap from "../utils/DMRoomMap";
import { type Reminder, reminderPresets, reminders, REMINDERS_TYPE } from "./reminders";

const ME = "@me:example.org";
const HOUR = 60 * 60 * 1000;

describe("reminders", () => {
    let client: MatrixClient;
    let content: object;
    let notify: ReturnType<typeof vi.fn<(reminder: Reminder) => void>>;

    beforeEach(() => {
        vi.useFakeTimers({ now: new Date(2027, 0, 4, 12) });
        localStorage.clear();
        content = {};
        const emitter = new TypedEventEmitter() as unknown as MatrixClient;
        const event = (): MatrixEvent => new MatrixEvent({ type: REMINDERS_TYPE, content });
        client = Object.assign(emitter, {
            getUserId: () => ME,
            getAccountData: event,
            setAccountData: async (_type: string, changed: object) => {
                content = changed;
                emitter.emit(ClientEvent.AccountData, event());
            },
        }) as unknown as MatrixClient;
        notify = vi.fn();
        reminders.start(client, notify);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("notifies once when the time comes, also after a reload", async () => {
        await reminders.set("!a", "$1", Date.now() + HOUR);
        expect(notify).not.toHaveBeenCalled();
        vi.advanceTimersByTime(HOUR + 1000);
        expect(notify).toHaveBeenCalledTimes(1);
        reminders.start(client, notify);
        expect(notify).toHaveBeenCalledTimes(1);
        await reminders.set("!a", "$1", Date.now() + HOUR);
        vi.advanceTimersByTime(HOUR + 1000);
        expect(notify).toHaveBeenCalledTimes(2);
    });

    it("takes anything written in a one-to-one chat as the answer to the only message marked there", async () => {
        const room = { roomId: "!a", client, currentState: { getStateEvents: () => topic } } as unknown as Room;
        const topic = { getContent: () => ({ topic: "WhatsApp private chat" }) };
        vi.spyOn(DMRoomMap, "shared").mockReturnValue({ getUserIdForRoomId: () => undefined } as never);
        const write = async (): Promise<void> => {
            const event = { type: "m.room.message", sender: ME, origin_server_ts: Date.now() + 1, content: {} };
            client.emit(RoomEvent.Timeline, new MatrixEvent(event), room, false, false, {} as never);
            await vi.advanceTimersByTimeAsync(0);
        };
        await reminders.set("!a", "$1");
        await reminders.set("!a", "$2");
        await write();
        expect(reminders.all).toHaveLength(2);
        await reminders.remove("$2");
        await write();
        expect(reminders.all).toHaveLength(0);
    });

    it("takes a new reaction in a one-to-one chat as an answer", async () => {
        const topic = { getContent: () => ({ topic: "WhatsApp private chat" }) };
        const room = { roomId: "!a", client, currentState: { getStateEvents: () => topic } } as unknown as Room;
        vi.spyOn(DMRoomMap, "shared").mockReturnValue({ getUserIdForRoomId: () => undefined } as never);
        const react = async (ts: number): Promise<void> => {
            const event = { type: "m.reaction", sender: ME, origin_server_ts: ts, content: {} };
            client.emit(RoomEvent.Timeline, new MatrixEvent(event), room, false, false, {} as never);
            await vi.advanceTimersByTimeAsync(0);
        };
        await react(Date.now() - HOUR);
        expect(reminders.noAnswerUntil("!a")).toBe(0);
        const now = Date.now();
        await react(now);
        expect(reminders.noAnswerUntil("!a")).toBe(now);
    });

    it("keeps changes made at the same time", async () => {
        await Promise.all([reminders.set("!a", "$1"), reminders.set("!b", "$2"), reminders.remove("$1")]);
        expect(reminders.all.map((r) => r.eventId)).toEqual(["$2"]);
    });

    it("takes no answer needed back with the marks", async () => {
        await reminders.set("!a", "$1");
        await reminders.set("!a", "$2", Date.now() + HOUR);
        await reminders.set("!b", "$3");
        await reminders.setNoAnswer(["!a"]);
        expect(reminders.all.map((r) => r.eventId)).toEqual(["$2", "$3"]);
        expect(reminders.noAnswerUntil("!a")).toBe(Date.now());
        await reminders.undoNoAnswer(["!a"]);
        expect(reminders.hasToAnswer("!a")).toBe(true);
        expect(reminders.noAnswerUntil("!a")).toBe(0);
    });

    it("ends when the user replies to the message", async () => {
        await reminders.set("!a", "$1");
        const reply = new MatrixEvent({
            type: "m.room.message",
            sender: ME,
            origin_server_ts: Date.now() + 1000,
            content: { "body": "Yes", "m.relates_to": { "m.in_reply_to": { event_id: "$1" } } },
        });
        (client as unknown as TypedEventEmitter<string, any>).emit(RoomEvent.Timeline, reply, undefined, false);
        await vi.waitFor(() => expect(reminders.all).toEqual([]));
    });

    it("offers no time twice, nor one that's nearly here", () => {
        const labels = (date: Date): string[] => reminderPresets(date).map((preset) => preset.label);
        expect(labels(new Date(2027, 0, 4, 12))).toEqual([
            "In 1 hour",
            "This evening",
            "Tomorrow morning",
            "Next Monday",
        ]);
        expect(labels(new Date(2027, 0, 3, 19, 45))).toEqual(["In 1 hour", "Tomorrow morning"]);
    });
});
