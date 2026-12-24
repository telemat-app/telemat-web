// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { EventEmitter } from "events";
import { act, cleanup, render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { chatFilters } from "../../../../telemat/chatFilters";
import { ChatFilters } from "./ChatFilters";

vi.mock("../../avatars/RoomAvatar", () => ({ default: () => null }));

describe("ChatFilters", () => {
    /** A tab with Teahouse and Fire Jam, and Old Camp, whose only chat is archived. */
    function show(showArchived: boolean): void {
        const spaces = ["Teahouse", "Fire Jam", "Old Camp"].map((name) => ({ roomId: `!${name}`, name }));
        const spaceStore = Object.assign(new EventEmitter(), {
            activeSpace: "!tab",
            getChildSpaces: () => spaces,
            getSpaceFilteredRoomIds: (id: string) => new Set([`${id} chat`]),
        });
        const client = {
            getRoom: (id: string) => ({
                isSpaceRoom: () => false,
                getMyMembership: () => "join",
                tags: id === "!Old Camp chat" ? { "m.lowpriority": {} } : {},
            }),
        };
        chatFilters.setShowArchived(showArchived);
        render(
            <SDKContext.Provider
                value={
                    {
                        spaceStore,
                        client,
                        roomListStore: Object.assign(new EventEmitter(), { isLoadingRooms: false }),
                    } as any
                }
            >
                <ChatFilters />
            </SDKContext.Provider>,
        );
    }
    beforeEach(() => chatFilters.toggleOpen());
    afterEach(() =>
        act(() => {
            chatFilters.clear();
            chatFilters.setShowArchived(false);
            chatFilters.toggleOpen();
        }),
    );

    it("keeps the communities behind a chip, and the picked one in sight", async () => {
        show(false);
        expect(screen.queryByText("Teahouse")).toBeNull();

        await userEvent.click(screen.getByRole("button", { name: "Communities" }));
        await userEvent.click(screen.getByText("Teahouse"));
        expect(chatFilters.communityId).toBe("!Teahouse");
        expect(screen.getByText("Teahouse")).toBeTruthy();
        expect(screen.queryByText("Fire Jam")).toBeNull();

        await userEvent.click(screen.getByText("Teahouse"));
        expect(chatFilters.communityId).toBeUndefined();
        expect(screen.queryByText("Teahouse")).toBeNull();
    });

    it("offers an archived community only in the archive", async () => {
        show(false);
        await userEvent.click(screen.getByRole("button", { name: "Communities" }));
        expect(screen.getByText("Teahouse")).toBeTruthy();
        expect(screen.queryByText("Old Camp")).toBeNull();
        cleanup();

        show(true);
        await userEvent.click(screen.getByRole("button", { name: "Communities" }));
        expect(screen.getByText("Old Camp")).toBeTruthy();
        expect(screen.queryByText("Teahouse")).toBeNull();
    });
});
