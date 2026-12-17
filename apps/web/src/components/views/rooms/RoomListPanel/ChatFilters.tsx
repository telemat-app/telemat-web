/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect } from "react";
import { ChatFilter } from "@vector-im/compound-web";
import { _t as sharedT } from "@element-hq/web-shared-components";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";
import { FilterEnum } from "../../../../stores/room-list-v3/skip-list/filters";
import { CHAT_FILTERS, CHAT_FILTERS_UPDATE_EVENT, chatFilters } from "../../../../telemat/chatFilters";
import RoomAvatar from "../../avatars/RoomAvatar";

// The shared components' strings, which the web's own translation keys don't list.
const _t = sharedT as unknown as (key: string) => string;

function label(filter: FilterEnum): string {
    switch (filter) {
        case FilterEnum.UnreadFilter:
            return _t("room_list|filters|unread");
        case FilterEnum.PeopleFilter:
            return _t("room_list|filters|people");
        case FilterEnum.RoomsFilter:
            return _t("room_list|filters|rooms");
        case FilterEnum.FavouriteFilter:
            return _t("room_list|filters|favourite");
        case FilterEnum.MentionsFilter:
            return _t("room_list|filters|mentions");
        default:
            return String(filter);
    }
}

/**
 * Telemat's filters, opened by the header's filter button, like in Telemat for Android: unread, people... and the open
 * tab's communities, of which picking one leaves only its chats in the list. They stay while a filter is on.
 */
export function ChatFilters(): JSX.Element | null {
    const { spaceStore } = useContext(SDKContext);
    const { open, filter, communityId } = useEventEmitterState(chatFilters, CHAT_FILTERS_UPDATE_EVENT, () => ({
        open: chatFilters.open,
        filter: chatFilters.filter,
        communityId: chatFilters.communityId,
    }));
    const communities = useEventEmitterState(spaceStore, UPDATE_SELECTED_SPACE, () =>
        spaceStore.activeSpace.startsWith("!") ? spaceStore.getChildSpaces(spaceStore.activeSpace) : [],
    );

    // Another tab's communities are others.
    useEffect(() => {
        if (communityId && !communities.some((space) => space.roomId === communityId)) chatFilters.clearCommunity();
    }, [communities, communityId]);

    if (!open && filter === undefined && communityId === undefined) return null;
    return (
        <div className="mx_TelematChatFilters" role="listbox" aria-label={_t("room_list|primary_filters")}>
            {CHAT_FILTERS.map((f) => (
                <ChatFilter
                    key={f}
                    role="option"
                    aria-selected={f === filter}
                    selected={f === filter}
                    onClick={() => chatFilters.toggleFilter(f)}
                >
                    {label(f)}
                </ChatFilter>
            ))}
            {communities.map((space) => (
                <ChatFilter
                    key={space.roomId}
                    role="option"
                    aria-selected={space.roomId === communityId}
                    selected={space.roomId === communityId}
                    onClick={() => chatFilters.toggleCommunity(space.roomId)}
                >
                    <span className="mx_TelematChatFilters_community">
                        <RoomAvatar size="16px" room={space} />
                        {space.name}
                    </span>
                </ChatFilter>
            ))}
        </div>
    );
}
