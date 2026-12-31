/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixEvent, RelationType, type Room } from "matrix-js-sdk/src/matrix";

import { FilterEnum, type Filter } from "../stores/room-list-v3/skip-list/filters";
import { bridgedCall, isCallStartedNotice } from "./bridgeNotices";
import { isOneToOne } from "./people";
import { reminders } from "./reminders";

/** Older ones aren't waited for any more. */
const WAITING_MS = 30 * 24 * 60 * 60 * 1000;

/** Whose turn it is after an event: the other's when the user wrote it, the user's when the other did. */
function turnAfter(event: MatrixEvent, userId: string): "mine" | "theirs" | undefined {
    if (event.isRedacted() || event.isRelation(RelationType.Replace)) return undefined;
    const isOwn = event.getSender() === userId;
    switch (event.getType()) {
        // A reaction of one's own is an answer; the other's to one's message asks for nothing.
        case EventType.Reaction:
            return isOwn ? "theirs" : undefined;
        case EventType.RoomMessage: {
            const content = event.getContent();
            const call = bridgedCall(content);
            // Someone who couldn't be reached waits; after a call that was held nobody does.
            if (call) return call.outcome === "missed" && !isOwn ? "mine" : "theirs";
            if (content.msgtype === "m.notice" || isCallStartedNotice(content.body ?? "")) return undefined;
            return isOwn ? "theirs" : "mine";
        }
        case EventType.Sticker:
        case EventType.RoomMessageEncrypted:
        case "org.matrix.msc3381.poll.start":
            return isOwn ? "theirs" : "mine";
        default:
            return undefined;
    }
}

/**
 * Whether someone waits for the user's answer in a chat: a one-to-one chat whose last message is the other's, read or
 * not, or any chat with a message marked as to be answered.
 */
export function isUnanswered(room: Room): boolean {
    if (reminders.hasToAnswer(room.roomId)) return true;
    if (!isOneToOne(room)) return false;
    const events = room.getLiveTimeline().getEvents();
    for (let i = events.length - 1; i >= 0; i--) {
        const turn = turnAfter(events[i], room.client.getSafeUserId());
        if (turn === "theirs") return false;
        if (turn === "mine") {
            const ts = events[i].getTs();
            return ts > Date.now() - WAITING_MS && ts > reminders.noAnswerUntil(room.roomId);
        }
    }
    return false;
}

export class UnansweredFilter implements Filter {
    public matches(room: Room): boolean {
        return isUnanswered(room);
    }

    public get key(): FilterEnum.UnansweredFilter {
        return FilterEnum.UnansweredFilter;
    }
}
