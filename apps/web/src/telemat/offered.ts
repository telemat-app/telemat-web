/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useContext, useEffect, useRef, useState } from "react";
import { KnownMembership } from "matrix-js-sdk/src/matrix";

import { SDKContext } from "../contexts/SDKContext";
import { useEventEmitterState } from "../hooks/useEventEmitter";
import { LISTS_LOADED_EVENT, LISTS_UPDATE_EVENT } from "../stores/room-list-v3/RoomListStoreV3";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { UPDATE_SELECTED_SPACE } from "../stores/spaces";
import { CHAT_FILTERS_UPDATE_EVENT, chatFilters } from "./chatFilters";
import { useLoadingChats } from "./quickStart";

/** Whether the archived chats are listed instead of the others. */
export function useShowArchived(): boolean {
    return useEventEmitterState(chatFilters, CHAT_FILTERS_UPDATE_EVENT, () => chatFilters.showArchived);
}

/**
 * Which of these are offered around the chat list: a messenger, an account or a community only where it has chats in the
 * list, archived ones in the archive and the others outside it (see docs/telemat-principles.md). Undefined while the
 * chats are loading, as it isn't known yet.
 *
 * @param ids - what may be offered
 * @param roomIdsOf - the chats of one of them
 */
export function useOffered(ids: string[], roomIdsOf: (id: string) => Set<string>): string[] | undefined {
    const { client, roomListStore, spaceStore } = useContext(SDKContext);
    const showArchived = useShowArchived();
    const isLoading = useLoadingChats();
    const [offered, setOffered] = useState<string[]>();
    const latest = useRef(roomIdsOf);
    useEffect(() => {
        latest.current = roomIdsOf;
    });

    const key = ids.join("\n");
    useEffect(() => {
        const hasChats = (id: string): boolean =>
            [...latest.current(id)].some((roomId) => {
                const room = client?.getRoom(roomId);
                if (!room || room.isSpaceRoom() || room.getMyMembership() !== KnownMembership.Join) return false;
                return Boolean(room.tags[DefaultTagID.LowPriority]) === showArchived;
            });
        const update = (): void => {
            if (isLoading || roomListStore.isLoadingRooms) return setOffered(undefined);
            const found = key ? key.split("\n").filter(hasChats) : [];
            setOffered((old) => (old?.join("\n") === found.join("\n") ? old : found));
        };
        update();
        roomListStore.on(LISTS_UPDATE_EVENT, update);
        roomListStore.on(LISTS_LOADED_EVENT, update);
        spaceStore.on(UPDATE_SELECTED_SPACE, update);
        return () => {
            roomListStore.off(LISTS_UPDATE_EVENT, update);
            roomListStore.off(LISTS_LOADED_EVENT, update);
            spaceStore.off(UPDATE_SELECTED_SPACE, update);
        };
    }, [client, roomListStore, spaceStore, showArchived, isLoading, key]);

    // Those found for others, e.g. of the tab open before, say nothing about these.
    return offered?.every((id) => ids.includes(id)) ? offered : undefined;
}
