// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";

import { FilterEnum } from "../stores/room-list-v3/skip-list/filters";

describe("chatFilters", () => {
    /** As after loading the page again. */
    async function load(): Promise<(typeof import("./chatFilters"))["chatFilters"]> {
        vi.resetModules();
        return (await import("./chatFilters")).chatFilters;
    }
    beforeEach(() => sessionStorage.clear());

    it("are the same after loading the page again", async () => {
        const before = await load();
        before.toggleFilter(FilterEnum.UnreadFilter);
        before.toggleCommunity("!community");
        before.setShowArchived(true);

        const after = await load();
        expect(after.filter).toBe(FilterEnum.UnreadFilter);
        expect(after.communityId).toBe("!community");
        expect(after.showArchived).toBe(true);

        after.clear();
        expect(after.isFiltering).toBe(false);
        expect(after.showArchived).toBe(true);
    });

    it("ignore what isn't a filter", async () => {
        sessionStorage.setItem("telemat_chat_filters", '{"filter":"low_priority","communityId":3}');
        expect((await load()).isFiltering).toBe(false);
    });
});
