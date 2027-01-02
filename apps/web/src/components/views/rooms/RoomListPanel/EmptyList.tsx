/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext } from "react";
import { Button } from "@vector-im/compound-web";
import { KnownMembership } from "matrix-js-sdk/src/matrix";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { FilterEnum } from "../../../../stores/room-list-v3/skip-list/filters";
import { calm, CALM_UPDATE_EVENT } from "../../../../telemat/calm";
import { CHAT_FILTERS_UPDATE_EVENT, chatFilters } from "../../../../telemat/chatFilters";
import { useLoadingChats } from "../../../../telemat/quickStart";
import { endFocus } from "./FocusBar";
import { FirstChats } from "./FirstChats";

const isLeft = (membership: string): boolean =>
    membership === KnownMembership.Leave || membership === KnownMembership.Ban;

const NOTHING: Partial<Record<FilterEnum, string>> = {
    [FilterEnum.UnreadFilter]: "You're all caught up 🍵",
    [FilterEnum.UnansweredFilter]: "Nobody waits for your answer",
    [FilterEnum.PeopleFilter]: "No chats with people",
    [FilterEnum.RoomsFilter]: "No groups",
    [FilterEnum.FavouriteFilter]: "No pinned chats",
    [FilterEnum.MentionsFilter]: "No mentions",
};

/**
 * In place of the chats when the filters, or the archive, leave none: what there's none of, and the way to the others.
 * Without either, nothing: then the list says itself how to start a chat.
 */
export function useEmptyList(): JSX.Element | undefined {
    const { client } = useContext(SDKContext);
    const { filter, communityId, showArchived } = useEventEmitterState(chatFilters, CHAT_FILTERS_UPDATE_EVENT, () => ({
        filter: chatFilters.filter,
        communityId: chatFilters.communityId,
        showArchived: chatFilters.showArchived,
    }));
    const { isFocused } = useEventEmitterState(calm, CALM_UPDATE_EVENT, () => calm.state);
    const isLoading = useLoadingChats();
    const hasNoChats =
        !isLoading && !client?.getVisibleRooms().some((room) => !room.isSpaceRoom() && !isLeft(room.getMyMembership()));
    const isFiltering = filter !== undefined || communityId !== undefined;
    if (!isFiltering && !showArchived) {
        if (hasNoChats) return <FirstChats />;
        if (!isFocused) return undefined;
        return (
            <div className="mx_TelematEmptyList" data-testid="empty-room-list">
                <span>No favourites here</span>
                <Button kind="tertiary" onClick={endFocus}>
                    End the focus
                </Button>
            </div>
        );
    }

    let title = (filter && NOTHING[filter]) ?? (showArchived ? "No archived chats" : "No chats");
    const community = communityId && client?.getRoom(communityId)?.name;
    if (community) title += ` in ${community}`;
    if (showArchived && filter) title += community ? "'s archive" : " in the archive";
    return (
        <div className="mx_TelematEmptyList" data-testid="empty-room-list">
            <span>{title}</span>
            <Button
                kind="tertiary"
                onClick={() => (isFiltering ? chatFilters.clear() : chatFilters.setShowArchived(false))}
            >
                {!isFiltering ? "Back to the chats" : showArchived ? "Show all archived chats" : "Show all chats"}
            </Button>
        </div>
    );
}
