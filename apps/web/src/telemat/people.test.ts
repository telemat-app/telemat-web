/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";

import { groupChats } from "./people";

const groups = (chats: { id: string; phone?: string }[], stored = {}): string[] =>
    [...new Set(groupChats(chats, stored).values())].map((group) => [...group].sort().join("")).sort();

describe("groupChats", () => {
    const chats = [
        { id: "a", phone: "420111" },
        { id: "b", phone: "420111" },
        { id: "c", phone: "420222" },
        { id: "d" },
        { id: "e" },
    ];

    it("puts chats with the same phone number together, and leaves the others alone", () => {
        expect(groups(chats)).toEqual(["ab"]);
    });

    it("adds what the user put together", () => {
        expect(groups(chats, { people: [{ rooms: ["b", "d"] }] })).toEqual(["abd"]);
        expect(groups(chats, { people: [{ rooms: ["d", "e", "left"] }] })).toEqual(["ab", "de"]);
    });

    it("keeps apart what the user separated, in either order", () => {
        expect(groups(chats, { separate: [["b", "a"]] })).toEqual([]);
        expect(groups(chats, { separate: [["a", "b"]], people: [{ rooms: ["a", "d"] }] })).toEqual(["ad"]);
    });

    it("has the user's word win over their own separation", () => {
        expect(groups(chats, { separate: [["a", "b"]], people: [{ rooms: ["a", "b"] }] })).toEqual(["ab"]);
    });

    it("puts a third chat with one of two that are apart", () => {
        const three = [...chats, { id: "f", phone: "420111" }];
        expect(groups(three, { separate: [["a", "b"]] })).toEqual(["af"]);
    });
});
