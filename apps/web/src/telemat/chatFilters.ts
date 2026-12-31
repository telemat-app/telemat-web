/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { logger } from "matrix-js-sdk/src/logger";

import { FilterEnum } from "../stores/room-list-v3/skip-list/filters";

export const CHAT_FILTERS_UPDATE_EVENT = "telemat.chat_filters_update";

type ChatFiltersEventHandlerMap = { [CHAT_FILTERS_UPDATE_EVENT]: () => void };

/** The filters offered, in order, as chips. */
export const CHAT_FILTERS: FilterEnum[] = [
    FilterEnum.UnreadFilter,
    FilterEnum.UnansweredFilter,
    FilterEnum.PeopleFilter,
    FilterEnum.RoomsFilter,
    FilterEnum.FavouriteFilter,
    FilterEnum.MentionsFilter,
];

const STORAGE_KEY = "telemat_chat_filters";

/**
 * What the chat list shows of the open tab: its chats or its archived ones, and the filters, like Telemat for
 * Android's: the header's filter button opens them, as chips (unread, people...) and the open tab's communities, of
 * which picking one leaves only its chats in the list. Shared by everything around the list, and kept in the browser's
 * tab, so that the list is the same after loading the page again (see docs/telemat-principles.md).
 */
class ChatFilters extends TypedEventEmitter<typeof CHAT_FILTERS_UPDATE_EVENT, ChatFiltersEventHandlerMap> {
    /** Whether the chips are shown. They also show while a filter is on. */
    public open = false;
    public filter?: FilterEnum;
    /** The community whose chats alone are listed. */
    public communityId?: string;
    /** Whether the archived chats are listed instead of the others. */
    public showArchived = false;

    public constructor() {
        super();
        try {
            const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "{}");
            this.open = saved.open === true;
            this.filter = CHAT_FILTERS.find((filter) => filter === saved.filter);
            this.communityId = typeof saved.communityId === "string" ? saved.communityId : undefined;
            this.showArchived = saved.showArchived === true;
        } catch (e) {
            logger.warn("Telemat: couldn't read the kept chat filters", e);
        }
    }

    public get isFiltering(): boolean {
        return this.filter !== undefined || this.communityId !== undefined;
    }

    public toggleOpen(): void {
        this.open = !this.open;
        this.update();
    }

    public toggleFilter(filter: FilterEnum): void {
        this.filter = this.filter === filter ? undefined : filter;
        this.update();
    }

    public toggleCommunity(communityId: string): void {
        this.communityId = this.communityId === communityId ? undefined : communityId;
        this.update();
    }

    /** Another tab was opened: its communities are others. */
    public clearCommunity(): void {
        if (this.communityId === undefined) return;
        this.communityId = undefined;
        this.update();
    }

    /** Every chat of the list again, archived or not as before. */
    public clear(): void {
        this.filter = undefined;
        this.communityId = undefined;
        this.update();
    }

    public setShowArchived(showArchived: boolean): void {
        this.showArchived = showArchived;
        this.update();
    }

    private update(): void {
        try {
            const { open, filter, communityId, showArchived } = this;
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ open, filter, communityId, showArchived }));
        } catch (e) {
            logger.warn("Telemat: couldn't keep the chat filters", e);
        }
        this.emit(CHAT_FILTERS_UPDATE_EVENT);
    }
}

export const chatFilters = new ChatFilters();
