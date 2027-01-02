/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, KnownMembership, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { isBridged } from "./origin";
import { isOneToOne } from "./people";

const BRIDGE_BOT = /^@(?:own[0-9a-f]{10}_)?(?:telegram|whatsapp|signal|instagram|messenger)bot:/;
/** How long after a bridged group was made its members still come in, as the bridge adds them. */
const SETTING_UP_MS = 10 * 60 * 1000;

/** Whether a user is a bridge's own, which makes the chats and isn't anybody in them. */
export const isBridgeBot = (userId: string | undefined): boolean => !!userId && BRIDGE_BOT.test(userId);

/**
 * What a bridge does to keep a chat on Matrix like the one on its messenger: making the room, inviting, setting its name.
 * Nobody in the chat did it, so it isn't shown. Someone joining or leaving a group is.
 */
export function isHousekeeping(event: MatrixEvent, room: Room): boolean {
    if (!event.isState() || !isBridged(room)) return false;
    if (isBridgeBot(event.getSender()) || isOneToOne(room)) return true;
    const made = room.currentState.getStateEvents(EventType.RoomCreate, "")?.getTs() ?? 0;
    if (event.getTs() < made + SETTING_UP_MS) return true;
    return (
        event.getType() === EventType.RoomMember &&
        event.getStateKey() === room.myUserId &&
        event.getContent().membership === KnownMembership.Join
    );
}
