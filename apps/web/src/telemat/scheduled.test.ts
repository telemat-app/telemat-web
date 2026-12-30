/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type ScheduledMessage, scheduledByDay, schedulePresets } from "./scheduled";
import { describe, expect, it } from "vitest";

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
            content: { body: delayId },
            sendAt: time.getTime(),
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
