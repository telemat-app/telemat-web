/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import { SDKContextClass } from "../contexts/SDKContextClass";
import { MatrixClientPeg } from "../MatrixClientPeg";
import PlatformPeg from "../PlatformPeg";
import { getRoomNotifsState, RoomNotifState } from "../RoomNotifs";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { RoomNotificationStateStore } from "../stores/notifications/RoomNotificationStateStore";
import { calm } from "./calm";
import { lastActivity } from "./lastActivity";
import { isQuietNow } from "./quietHours";

/** One notification for the groups and channels with something unread from after the last one. */
export function notifyOfDigest(since: Date): void {
    const client = MatrixClientPeg.get();
    const platform = PlatformPeg.get();
    if (!client || !platform?.supportsNotifications() || !platform.maySendNotifications()) return;
    const count = (room: Room): number => RoomNotificationStateStore.instance.getRoomState(room).count;
    const rooms = client
        .getVisibleRooms()
        .filter(
            (room) =>
                !room.isSpaceRoom() &&
                room.getMyMembership() === "join" &&
                calm.isInDigest(room) &&
                calm.isInFocus(room) &&
                !room.tags[DefaultTagID.LowPriority] &&
                getRoomNotifsState(client, room.roomId) !== RoomNotifState.Mute &&
                !isQuietNow(room, SDKContextClass.instance.spaceStore) &&
                lastActivity(room) > since.getTime() &&
                count(room) > 0,
        )
        .sort((a, b) => count(b) - count(a));
    if (rooms.length === 0) return;
    platform.displayNotification(
        digestTitle(
            rooms.reduce((sum, room) => sum + count(room), 0),
            rooms.length,
        ),
        rooms.map(({ name }) => name).join(", "),
        null,
        rooms[0],
    );
}

export function digestTitle(messages: number, chats: number): string {
    return `${messages} ${messages === 1 ? "message" : "messages"} in ${chats === 1 ? "a group" : `${chats} groups`}`;
}
