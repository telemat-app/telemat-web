/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixEvent, RelationType, type Room } from "matrix-js-sdk/src/matrix";

import { bridgedCall } from "./bridgeNotices";
import { isOwnSender } from "./ownAccounts";

/**
 * Whether it's a message to read, not a reaction, an edit, what's left of a deleted message or a call the user answered
 * or declined on the phone, which the server counted while it rang.
 */
function isMessage(event: MatrixEvent): boolean {
    const type = event.getType();
    if (type === EventType.Reaction || type === EventType.RoomRedaction) return false;
    if (event.isRedacted() || event.isRelation(RelationType.Replace)) return false;
    const outcome = bridgedCall(event.getContent())?.outcome;
    return outcome !== "ended" && outcome !== "declined";
}

/**
 * The server's count of a chat's unread messages, without those the user must have seen: the ones before their own last
 * message, e.g. a reply from the messenger's own app, which the server goes on counting. Never more than the messages of
 * others after that, or after the last one read, where that much of the chat is loaded.
 */
export function capUnreadCount(room: Room, count: number): number {
    if (count <= 0) return count;
    const timeline = room.getLiveTimeline();
    const events = timeline.getEvents();
    const readUpTo = room.getEventReadUpTo(room.myUserId);
    let others = 0;
    for (let i = events.length - 1; i >= 0; i--) {
        const event = events[i];
        if (event.getId() === readUpTo) return others;
        // The whole chat is loaded.
        if (event.getType() === EventType.RoomCreate) return others;
        // Those who joined, a new name etc.; what the user did to the chat isn't an answer to its messages either.
        if (event.isState()) continue;
        if (isOwnSender(room.client, event.getSender())) return others;
        // The server may have counted a message deleted since.
        if (!isMessage(event)) continue;
        others++;
        if (others >= count) return count;
    }
    // What came before isn't loaded, so the server knows better.
    return count;
}
