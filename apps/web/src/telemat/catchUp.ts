/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { Direction, EventType, type MatrixClient, type Room, TimelineWindow } from "matrix-js-sdk/src/matrix";

import { assistant, type SummaryLine, translatableText } from "./assistant";

/** From how many unread messages on a summary saves time. */
const WORTH_IT = 30;
/** More than this, and only the newest are summed up. */
const MAX_MESSAGES = 500;

/** Whether there's so much after the read marker that "Catch me up" is offered. */
export function isWorthCatchingUp(room: Room, readMarkerId: string | null): boolean {
    if (!assistant.isOffered) return false;
    const events = room.getLiveTimeline().getEvents();
    const marker = events.findIndex((event) => event.getId() === readMarkerId);
    const count = events.slice(marker + 1).filter((event) => event.getType() === EventType.RoomMessage).length;
    // Before what's loaded there are more.
    return count >= (marker >= 0 ? WORTH_IT : WORTH_IT / 2);
}

export interface Unread {
    lines: SummaryLine[];
    /** When the first of them was sent, in ms since the epoch. */
    since: number;
    /** There were more before them than are summed up. */
    hasMore: boolean;
}

/** The texts of the messages after the read marker, oldest first. */
export async function loadUnread(client: MatrixClient, room: Room, readMarkerId: string | null): Promise<Unread> {
    const window = new TimelineWindow(client, room.getUnfilteredTimelineSet(), { windowLimit: MAX_MESSAGES });
    await window.load(undefined, 50);
    const markerIndex = (): number => window.getEvents().findIndex((event) => event.getId() === readMarkerId);
    while (markerIndex() < 0 && window.getEvents().length < MAX_MESSAGES) {
        if (!(await window.paginate(Direction.Backward, 100))) break;
    }
    const marker = markerIndex();
    const events = window
        .getEvents()
        .slice(marker + 1)
        .filter((event) => !event.isRelation("m.replace"));
    await Promise.all(events.map((event) => client.decryptEventIfNeeded(event)));
    const withText = events.filter((event) => event.getType() === EventType.RoomMessage && translatableText(event));
    return {
        lines: withText.map((event) => ({
            sender: event.sender?.rawDisplayName ?? event.getSender() ?? "",
            text: translatableText(event),
        })),
        since: (withText[0] ?? events[0])?.getTs() ?? Date.now(),
        hasMore: marker < 0 && window.canPaginate(Direction.Backward),
    };
}
