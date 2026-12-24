// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { EventEmitter } from "events";
import { act, render, screen } from "test-utils-rtl";
import { afterEach, describe, expect, it } from "vitest";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { chatFilters } from "../../../../telemat/chatFilters";
import { AccountChips } from "./AccountChips";

describe("AccountChips", () => {
    const accounts = ["!one", "!two", "!three"];

    /** Three accounts, of which the first two have chats, and the second and third archived ones. */
    function show(activeSpace: string, isLoadingRooms = false): void {
        const spaceStore = Object.assign(new EventEmitter(), {
            activeSpace,
            telematShowsOwnAccount: false,
            telematAccountGroups: new Map([["Some messenger", accounts]]),
            telematGroupOf: () => accounts,
            telematAccountRoomIds: (id: string) =>
                new Set({ "!one": ["!a"], "!two": ["!a", "!old"], "!three": ["!old"] }[id]),
        });
        const client = {
            getRoom: (id: string) => ({
                isSpaceRoom: () => false,
                getMyMembership: () => "join",
                tags: id === "!old" ? { "m.lowpriority": {} } : {},
            }),
        };
        const roomListStore = Object.assign(new EventEmitter(), { isLoadingRooms });
        render(
            <SDKContext.Provider value={{ spaceStore, client, roomListStore } as any}>
                <AccountChips />
            </SDKContext.Provider>,
        );
    }
    const shown = (): (string | null)[] => screen.getAllByRole("tab").map((tab) => tab.textContent);

    afterEach(() => act(() => chatFilters.setShowArchived(false)));

    it("offers the accounts with chats in the list, each with its own number", () => {
        show("!one");
        expect(shown()).toEqual(["All", "1Account 1", "2Account 2"]);

        act(() => chatFilters.setShowArchived(true));
        expect(shown()).toEqual(["All", "2Account 2", "3Account 3"]);
    });

    it("keeps the picked account, and all of them while loading", () => {
        show("!three");
        expect(shown()).toContain("3Account 3");
        document.body.innerHTML = "";

        show("!one", true);
        expect(shown()).toHaveLength(4);
    });
});
