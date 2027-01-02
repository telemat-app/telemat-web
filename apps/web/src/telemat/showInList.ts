/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { Action } from "../dispatcher/actions";
import defaultDispatcher from "../dispatcher/dispatcher";
import { SDKContextClass } from "../contexts/SDKContextClass";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { MetaSpace } from "../stores/spaces";
import { chatFilters } from "./chatFilters";
import { isPhone } from "./phone";

/** Emitted for the list to go to a chat's row and light it up. */
export const SHOW_IN_LIST_EVENT = "telemat.show_in_list";

const WAIT_MS = 5000;

class ShownInList extends TypedEventEmitter<typeof SHOW_IN_LIST_EVENT, { [SHOW_IN_LIST_EVENT]: (room: Room) => void }> {
    /** The chat to show once there's a list, as on a phone it isn't there beside an open chat. */
    public waiting?: Room;
}

export const shownInList = new ShownInList();

/**
 * On a phone, going back from a chat opened from the search leads to the list: there it's shown where that chat is, as it
 * may be far from what the list showed before.
 */
export function showInListOnBack(room: Room): void {
    if (!isPhone()) return;
    const stop = defaultDispatcher.register((payload) => {
        if (payload.action === Action.ViewRoom && payload.room_id === room.roomId) return;
        if (payload.action !== Action.ViewHomePage && payload.action !== Action.ViewRoom) return;
        defaultDispatcher.unregister(stop);
        // Once it's gone back.
        if (payload.action === Action.ViewHomePage) window.setTimeout(() => showInList(room, false));
    });
}

/** Shows a chat where it is in the chat list, in its tab or the archive, whatever the list showed before. */
export function showInList(room: Room, goToList = true): void {
    const { spaceStore } = SDKContextClass.instance;
    chatFilters.clear();
    const isArchived = !!room.tags[DefaultTagID.LowPriority];
    if (chatFilters.showArchived !== isArchived) chatFilters.setShowArchived(isArchived);
    if (!spaceStore.getSpaceFilteredRoomIds(spaceStore.activeSpace).has(room.roomId)) {
        spaceStore.setActiveSpace(MetaSpace.Home);
    }
    shownInList.waiting = room;
    // It may not be in the list at all: then it isn't for the list to jump there any time later.
    window.setTimeout(() => {
        if (shownInList.waiting === room) shownInList.waiting = undefined;
    }, WAIT_MS);
    if (goToList && isPhone()) defaultDispatcher.dispatch({ action: Action.ViewHomePage });
    shownInList.emit(SHOW_IN_LIST_EVENT, room);
}
