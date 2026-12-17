/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { FilterEnum } from "../stores/room-list-v3/skip-list/filters";

export const CHAT_FILTERS_UPDATE_EVENT = "telemat.chat_filters_update";

type ChatFiltersEventHandlerMap = { [CHAT_FILTERS_UPDATE_EVENT]: () => void };

/** The filters offered, in order, as chips. */
export const CHAT_FILTERS: FilterEnum[] = [
    FilterEnum.UnreadFilter,
    FilterEnum.PeopleFilter,
    FilterEnum.RoomsFilter,
    FilterEnum.FavouriteFilter,
    FilterEnum.MentionsFilter,
];

/**
 * The chat list's filters, like Telemat for Android's: the header's filter button opens them, as chips (unread,
 * people...) and the open tab's communities, of which picking one leaves only its chats in the list. Shared by the
 * button, the chips and the list.
 */
class ChatFilters extends TypedEventEmitter<typeof CHAT_FILTERS_UPDATE_EVENT, ChatFiltersEventHandlerMap> {
    /** Whether the chips are shown. They also show while a filter is on. */
    public open = false;
    public filter?: FilterEnum;
    /** The community whose chats alone are listed. */
    public communityId?: string;

    public get isFiltering(): boolean {
        return this.filter !== undefined || this.communityId !== undefined;
    }

    public toggleOpen(): void {
        this.open = !this.open;
        this.emit(CHAT_FILTERS_UPDATE_EVENT);
    }

    public toggleFilter(filter: FilterEnum): void {
        this.filter = this.filter === filter ? undefined : filter;
        this.emit(CHAT_FILTERS_UPDATE_EVENT);
    }

    public toggleCommunity(communityId: string): void {
        this.communityId = this.communityId === communityId ? undefined : communityId;
        this.emit(CHAT_FILTERS_UPDATE_EVENT);
    }

    /** Another tab was opened: its communities are others. */
    public clearCommunity(): void {
        if (this.communityId === undefined) return;
        this.communityId = undefined;
        this.emit(CHAT_FILTERS_UPDATE_EVENT);
    }
}

export const chatFilters = new ChatFilters();
