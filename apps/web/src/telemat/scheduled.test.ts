/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    groupScheduled,
    type ScheduledMessage,
    scheduledByDay,
    scheduledMessages,
    scheduledMessageText,
    schedulePresets,
    scheduledText,
} from "./scheduled";

describe("schedulePresets", () => {
    it("offers this morning's 8:00 first in the night", () => {
        const [morning] = schedulePresets(new Date(2026, 11, 30, 1, 20));
        expect(morning).toEqual({ label: "This morning", time: new Date(2026, 11, 30, 8).getTime() });
    });

    it("offers tomorrow's 8:00 first during the day", () => {
        const [morning, hour, evening] = schedulePresets(new Date(2026, 11, 30, 12, 34, 56));
        expect(morning).toEqual({ label: "Tomorrow morning", time: new Date(2026, 11, 31, 8).getTime() });
        expect(hour.time).toBe(new Date(2026, 11, 30, 13, 34).getTime());
        expect(evening).toEqual({ label: "This evening", time: new Date(2026, 11, 30, 20).getTime() });
    });
});

describe("scheduledByDay", () => {
    it("groups the messages by today, tomorrow and later days", () => {
        const at = (delayId: string, time: Date): ScheduledMessage => ({
            delayId,
            roomId: "!room:server",
            sendAt: time.getTime(),
            parts: [{ delayId, content: { body: delayId } }],
        });
        const days = scheduledByDay(
            [
                at("a", new Date(2026, 11, 30, 23)),
                at("b", new Date(2026, 11, 31, 8)),
                at("c", new Date(2026, 11, 31, 20)),
                at("d", new Date(2027, 0, 5, 8)),
            ],
            new Date(2026, 11, 30, 12),
        );
        expect(days.map(({ messages }) => messages.map((m) => m.delayId))).toEqual([["a"], ["b", "c"], ["d"]]);
        expect(days[0].day).toBe("Today");
        expect(days[1].day).toBe("Tomorrow");
        expect(days[2].day).toContain("2027");
    });
});

describe("scheduled files", () => {
    const photo = (name: string, group?: string): any => ({
        msgtype: "m.image",
        body: name,
        url: `mxc://hs/${name}`,
        info: { thumbnail_url: `mxc://hs/${name}-small` },
        ...(group && { "app.telemat.scheduled": { group } }),
    });

    /** A homeserver that keeps the delayed events. */
    const aClient = (failOn?: string): { client: MatrixClient; events: any[]; sent: string[] } => {
        const events: any[] = [];
        const sent: string[] = [];
        let id = 0;
        const remove = (delayId: string): any => {
            const index = events.findIndex((e) => e.delay_id === delayId);
            return events.splice(index, 1)[0];
        };
        const client = {
            getHomeserverUrl: () => "https://hs",
            getAccessToken: () => "token",
            _unstable_getDelayedEvents: async () => ({ delayed_events: [...events].reverse() }),
            _unstable_sendDelayedEvent: async (
                room_id: string,
                delay: number,
                _thread: null,
                type: string,
                content: any,
            ) => {
                if (content.body === failOn) throw new Error("too many");
                const delay_id = `${++id}`;
                events.push({ delay_id, room_id, type, content, delay, running_since: 1000 });
                return { delay_id };
            },
            _unstable_cancelScheduledDelayedEvent: async (delayId: string) => void remove(delayId),
            _unstable_sendScheduledDelayedEvent: async (delayId: string) =>
                void sent.push(remove(delayId).content.body),
        };
        return { client: client as unknown as MatrixClient, events, sent };
    };

    afterEach(() => vi.unstubAllGlobals());

    const inAnHour = (): number => Date.now() + 3600_000;

    it("are one message, sent in order", async () => {
        const { client, events, sent } = aClient();
        const last = { ...photo("c"), filename: "c", body: "Look!" };
        await scheduledMessages.schedule(client, "!r", null, [photo("a"), photo("b"), last], inAnHour());
        expect(events.map((e) => e.delay - events[0].delay)).toEqual([0, 1000, 2000]);
        expect(scheduledMessages.messages).toHaveLength(1);
        const [message] = scheduledMessages.messages;
        expect(message.parts.map(({ content }) => content.filename ?? content.body)).toEqual(["a", "b", "c"]);
        expect(scheduledText(message)).toBe("Look!");
        await scheduledMessages.sendNow(client, message);
        expect(sent).toEqual(["a", "b", "Look!"]);
        expect(scheduledMessages.messages).toEqual([]);
    });

    it("are all scheduled or none", async () => {
        const { client, events } = aClient("b");
        await expect(
            scheduledMessages.schedule(client, "!r", null, [photo("a"), photo("b")], inAnHour()),
        ).rejects.toThrow("too many");
        expect(events).toEqual([]);
    });

    it("keep their names when the caption changes", async () => {
        const { client } = aClient();
        await scheduledMessages.schedule(client, "!r", null, [photo("a"), photo("b")], inAnHour());
        expect(scheduledMessageText(scheduledMessages.messages[0])).toBe("2 photos");
        await scheduledMessages.replace(client, scheduledMessages.messages[0], "Hi", inAnHour());
        expect(scheduledMessages.messages).toHaveLength(1);
        expect(scheduledMessages.messages[0].parts[1].content).toMatchObject({ body: "Hi", filename: "b" });
        await scheduledMessages.replace(client, scheduledMessages.messages[0], "", inAnHour());
        expect(scheduledMessages.messages[0].parts[1].content.body).toBe("b");
        expect(scheduledText(scheduledMessages.messages[0])).toBe("");
    });

    it("aren't sent again when they were sent while being changed", async () => {
        const { client, events } = aClient();
        await scheduledMessages.schedule(client, "!r", null, [photo("a"), photo("b")], inAnHour());
        const message = scheduledMessages.messages[0];
        const cancel = client._unstable_cancelScheduledDelayedEvent.bind(client);
        client._unstable_cancelScheduledDelayedEvent = async (id) => {
            if (id === message.delayId) throw new Error("Not found");
            return cancel(id);
        };
        await expect(scheduledMessages.replace(client, message, "Hi", inAnHour())).rejects.toThrow("Not found");
        expect(events.map((e) => e.content.body)).toEqual(["a", "b"]);
    });

    it("are deleted from the server with the message, but not another app's", async () => {
        const { client, events } = aClient();
        const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
        vi.stubGlobal("fetch", fetch);
        await scheduledMessages.schedule(client, "!r", null, [photo("a")], inAnHour());
        await scheduledMessages.cancel(client, scheduledMessages.messages[0]);
        expect(events).toEqual([]);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ uris: ["mxc://hs/a", "mxc://hs/a-small"] });

        const [other] = groupScheduled([{ delayId: "x", roomId: "!r", content: photo("b"), sendAt: 1 }]);
        events.push({ delay_id: "x" });
        await scheduledMessages.cancel(client, other);
        expect(fetch).toHaveBeenCalledTimes(1);
    });
});
