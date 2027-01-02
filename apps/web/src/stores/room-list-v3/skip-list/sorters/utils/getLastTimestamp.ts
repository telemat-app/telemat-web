/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    EventTimeline,
    EventType,
    M_POLL_START,
    type MatrixEvent,
    RelationType,
    type Room,
} from "matrix-js-sdk/src/matrix";

import { EffectiveMembership, getEffectiveMembership } from "../../../../../utils/membership";
import shouldHideEvent from "../../../../../shouldHideEvent";
import { drafts } from "../../../../../telemat/drafts";

/** Telemat: the events that move a chat up, like Telegram: messages, not reactions, edits or membership changes. */
const MESSAGE_TYPES = new Set<string>([
    EventType.RoomMessage,
    EventType.RoomMessageEncrypted,
    EventType.Sticker,
    EventType.CallInvite,
    M_POLL_START.name,
    M_POLL_START.altName,
]);

function isChatMessage(event: MatrixEvent): boolean {
    return (
        MESSAGE_TYPES.has(event.getType()) &&
        !event.isRelation(RelationType.Replace) &&
        !event.isRedacted() &&
        !shouldHideEvent(event)
    );
}

/**
 * For a given room, this function returns a timestamp that can be used for recency sorting.
 * @param r room for which the timestamp is calculated
 * @param userId mxId of the current user
 * @returns timestamp
 */
export const getLastTimestamp = (r: Room, userId: string): number => {
    const mainTimelineLastTs = ((): number => {
        const timeline = r.getLiveTimeline().getEvents();

        // If the room hasn't been joined yet, it probably won't have a timeline to
        // parse. We'll still fall back to the timeline if this fails, but chances
        // are we'll at least have our own membership event to go off of.
        const effectiveMembership = getEffectiveMembership(r.getMyMembership());
        if (effectiveMembership !== EffectiveMembership.Join) {
            const membershipEvent = r
                .getLiveTimeline()
                .getState(EventTimeline.FORWARDS)
                ?.getStateEvents(EventType.RoomMember, userId);
            if (membershipEvent && !Array.isArray(membershipEvent)) {
                return membershipEvent.getTs();
            }
        }

        for (let i = timeline.length - 1; i >= 0; --i) {
            const ev = timeline[i];
            if (!ev.getTs()) continue; // skip events that don't have timestamps (tests only?)

            if (isChatMessage(ev)) return ev.getTs();
        }

        // Telemat: no message in what's loaded, as for a new chat: when the server last bumped it (MSC4186).
        const bumpStamp = r.getBumpStamp();
        if (bumpStamp) return bumpStamp;

        // we might only have events that don't trigger the unread indicator,
        // in which case use the oldest event even if normally it wouldn't count.
        // This is better than just assuming the last event was forever ago.
        return timeline[0]?.getTs() ?? 0;
    })();

    const threadLastEventTimestamps = r.getThreads().map((thread) => {
        const event = thread.replyToEvent ?? thread.rootEvent;
        return event?.getTs() ?? 0;
    });

    // Telemat: an unsent message moves a chat up too.
    return Math.max(mainTimelineLastTs, drafts.timeOf(r.roomId), ...threadLastEventTimestamps);
};
