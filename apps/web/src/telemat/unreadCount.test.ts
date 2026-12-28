/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { type Room } from "matrix-js-sdk/src/matrix";

import { capUnreadCount } from "./unreadCount";

/**
 * A chat from a line of events: "a" is another's message, "m" the user's own, "s" someone joining,
 * "h" a call from another answered on the phone, "x" one missed, "r" a reaction, "e" an edit, "d" a deleted message, "c" its start.
 */
function chat(line: string, readUpTo?: number): Room {
    const events = [...line].map((kind, i) => ({
        getId: () => `$${i}`,
        getSender: () => (kind === "m" ? "@me:x" : "@a:x"),
        getType: () => ({ c: "m.room.create", r: "m.reaction" })[kind] ?? "m.room.message",
        getContent: () =>
            "hx".includes(kind) ? { "app.telemat.call": { state: kind === "h" ? "ended" : "missed" } } : {},
        isRedacted: () => kind === "d",
        isRelation: () => kind === "e",
        isState: () => "sc".includes(kind),
    }));
    return {
        myUserId: "@me:x",
        client: { getUserId: () => "@me:x" },
        getLiveTimeline: () => ({ getEvents: () => events }),
        getEventReadUpTo: () => (readUpTo === undefined ? null : `$${readUpTo}`),
    } as unknown as Room;
}

describe("capUnreadCount", () => {
    it("counts nothing before the user's own last message", () => {
        expect(capUnreadCount(chat("aam"), 2)).toBe(0);
        expect(capUnreadCount(chat("aamsa"), 3)).toBe(1);
    });

    it("counts nothing before the last one read", () => {
        expect(capUnreadCount(chat("aaaa", 2), 4)).toBe(1);
        expect(capUnreadCount(chat("aaaa", 3), 4)).toBe(0);
    });

    it("counts nothing in a chat without messages", () => {
        expect(capUnreadCount(chat("css"), 1)).toBe(0);
    });

    it("counts no reactions, edits or deleted messages", () => {
        expect(capUnreadCount(chat("amr"), 1)).toBe(0);
        expect(capUnreadCount(chat("maeedr"), 5)).toBe(1);
        expect(capUnreadCount(chat("csdd"), 1)).toBe(0);
    });

    it("counts missed calls, but not those answered on the phone", () => {
        expect(capUnreadCount(chat("mh"), 1)).toBe(0);
        expect(capUnreadCount(chat("mahx"), 3)).toBe(2);
    });

    it("believes the server where not enough is loaded, or when it counts less", () => {
        expect(capUnreadCount(chat("aa"), 17)).toBe(17);
        expect(capUnreadCount(chat("maaa"), 1)).toBe(1);
        expect(capUnreadCount(chat(""), 2)).toBe(2);
    });
});
