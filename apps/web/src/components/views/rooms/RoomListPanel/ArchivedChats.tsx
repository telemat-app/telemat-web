/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useContext, useEffect, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { LISTS_UPDATE_EVENT } from "../../../../stores/room-list-v3/RoomListStoreV3";
import { DefaultTagID } from "../../../../stores/room-list-v3/skip-list/tag";
import {
    RoomNotificationStateStore,
    UPDATE_STATUS_INDICATOR,
} from "../../../../stores/notifications/RoomNotificationStateStore";
import { UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";

interface ArchivedChatsProps {
    /** Whether the archived chats are shown. */
    showArchived: boolean;
    onShowArchived: (show: boolean) => void;
}

interface Archived {
    count: number;
    unread: number;
    /** The most recent archived chats, for the row's preview. */
    rooms: { name: string; unread: boolean }[];
}

/**
 * Telemat's "Archived chats" row, the first of the room list, like Telegram's and WhatsApp's: the archived chats of the
 * selected space, with how many have unread messages; once opened, a row to go back.
 */
export function ArchivedChats({ showArchived, onShowArchived }: ArchivedChatsProps): JSX.Element | null {
    const sdkContext = useContext(SDKContext);
    const roomListStore = sdkContext.roomListStore;
    const spaceStore = sdkContext.spaceStore;
    const [archived, setArchived] = useState<Archived>({ count: 0, unread: 0, rooms: [] });

    const recount = useCallback(() => {
        const client = sdkContext.client;
        if (!client) return;
        const notifications = RoomNotificationStateStore.instance;
        const rooms: { name: string; unread: boolean; ts: number }[] = [];
        for (const room of client.getVisibleRooms()) {
            if (room.isSpaceRoom() || !room.tags[DefaultTagID.LowPriority]) continue;
            if (!spaceStore.isRoomInSpace(spaceStore.activeSpace, room.roomId)) continue;
            rooms.push({ name: room.name, unread: isUnread(room, notifications), ts: room.getLastActiveTimestamp() });
        }
        rooms.sort((a, b) => b.ts - a.ts);
        setArchived({
            count: rooms.length,
            unread: rooms.filter((r) => r.unread).length,
            rooms: rooms.slice(0, 6),
        });
    }, [sdkContext.client, spaceStore]);

    useEffect(() => {
        roomListStore.on(LISTS_UPDATE_EVENT, recount);
        spaceStore.on(UPDATE_SELECTED_SPACE, recount);
        RoomNotificationStateStore.instance.on(UPDATE_STATUS_INDICATOR, recount);
        recount();
        return () => {
            roomListStore.off(LISTS_UPDATE_EVENT, recount);
            spaceStore.off(UPDATE_SELECTED_SPACE, recount);
            RoomNotificationStateStore.instance.off(UPDATE_STATUS_INDICATOR, recount);
        };
    }, [roomListStore, spaceStore, recount]);

    if (showArchived) {
        return (
            <button className="mx_TelematArchived_back" onClick={() => onShowArchived(false)}>
                <span aria-hidden>←</span>
                <span>Archived chats</span>
            </button>
        );
    }
    if (archived.count === 0) return null;
    return (
        <button className="mx_TelematArchived" onClick={() => onShowArchived(true)}>
            <span className="mx_TelematArchived_icon" aria-hidden>
                <ArchiveIcon />
            </span>
            <span className="mx_TelematArchived_text">
                <span className="mx_TelematArchived_title">Archived chats</span>
                <span className="mx_TelematArchived_preview">
                    {archived.rooms.map((r, i) => (
                        <React.Fragment key={i}>
                            {i > 0 && ", "}
                            {r.unread ? <strong>{r.name}</strong> : r.name}
                        </React.Fragment>
                    ))}
                </span>
            </span>
            {archived.unread > 0 && <span className="mx_TelematArchived_count">{archived.unread}</span>}
        </button>
    );
}

function isUnread(room: Room, notifications: RoomNotificationStateStore): boolean {
    const state = notifications.getRoomState(room);
    return state.hasUnreadCount || state.isUnread;
}

function ArchiveIcon(): JSX.Element {
    return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20.54 5.23 19.15 3.55C18.88 3.21 18.47 3 18 3H6c-.47 0-.88.21-1.16.55L3.46 5.23C3.17 5.57 3 6.02 3 6.5V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6.5c0-.48-.17-.93-.46-1.27ZM12 17.5 6.5 12H10v-2h4v2h3.5L12 17.5ZM5.12 5l.81-1h12l.94 1H5.12Z" />
        </svg>
    );
}
