/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect, useState } from "react";
import { ChatFilter } from "@vector-im/compound-web";
import ChevronDownIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-down";
import { type Room } from "matrix-js-sdk/src/matrix";
import { _t as sharedT } from "@element-hq/web-shared-components";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";
import { FilterEnum } from "../../../../stores/room-list-v3/skip-list/filters";
import { CHAT_FILTERS, CHAT_FILTERS_UPDATE_EVENT, chatFilters } from "../../../../telemat/chatFilters";
import { useOffered } from "../../../../telemat/offered";
import RoomAvatar from "../../avatars/RoomAvatar";

// The shared components' strings, which the web's own translation keys don't list.
const _t = sharedT as unknown as (key: string) => string;

function label(filter: FilterEnum): string {
    switch (filter) {
        case FilterEnum.UnreadFilter:
            return _t("room_list|filters|unread");
        case FilterEnum.UnansweredFilter:
            return "Unanswered";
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

/** The open tab's communities to pick from, or undefined while it isn't known which have chats in the list. */
function useCommunities(): Room[] | undefined {
    const { spaceStore } = useContext(SDKContext);
    const activeSpace = useEventEmitterState(spaceStore, UPDATE_SELECTED_SPACE, () => spaceStore.activeSpace);
    const communities = activeSpace.startsWith("!") ? spaceStore.getChildSpaces(activeSpace) : [];
    const offered = useOffered(
        communities.map((space) => space.roomId),
        (id) => spaceStore.getSpaceFilteredRoomIds(id),
    );
    return offered && communities.filter((space) => offered.includes(space.roomId));
}

/**
 * Telemat's filters, opened by the header's filter button, like in Telemat for Android: unread, people... and the open
 * tab's communities, unfolded by a chip, of which picking one leaves only its chats in the list. They stay while a
 * filter is on.
 */
export function ChatFilters(): JSX.Element | null {
    const { open, filter, communityId } = useEventEmitterState(chatFilters, CHAT_FILTERS_UPDATE_EVENT, () => ({
        open: chatFilters.open,
        filter: chatFilters.filter,
        communityId: chatFilters.communityId,
    }));
    const offered = useCommunities();
    const communities = offered ?? [];
    // There can be many: they're behind a chip of their own.
    const [showCommunities, setShowCommunities] = useState(false);

    const isGone = !!offered && !offered.some((space) => space.roomId === communityId);
    // Another tab's communities are others, and so are the archive's.
    useEffect(() => {
        if (communityId && isGone) chatFilters.clearCommunity();
    }, [isGone, communityId]);

    const chip = (space: Room): JSX.Element => (
        <ChatFilter
            key={space.roomId}
            role="option"
            aria-selected={space.roomId === communityId}
            selected={space.roomId === communityId}
            onClick={() => {
                chatFilters.toggleCommunity(space.roomId);
                setShowCommunities(false);
            }}
        >
            <span className="mx_TelematChatFilters_community">
                <RoomAvatar size="16px" room={space} />
                <span>{space.name}</span>
            </span>
        </ChatFilter>
    );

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
            {communities.length > 0 && (
                <button
                    type="button"
                    className="mx_TelematChatFilters_more"
                    aria-expanded={showCommunities}
                    onClick={() => setShowCommunities((shown) => !shown)}
                >
                    Communities
                    <ChevronDownIcon />
                </button>
            )}
            {showCommunities ? (
                <div className="mx_TelematChatFilters_communities">{communities.map(chip)}</div>
            ) : (
                // The one that's on stays in sight, to be turned off.
                communities.filter((space) => space.roomId === communityId).map(chip)
            )}
        </div>
    );
}
