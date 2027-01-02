/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import { EventType, RelationType } from "matrix-js-sdk/src/matrix";

import { MatrixClientPeg } from "../MatrixClientPeg";
import { isPhone } from "./phone";
import { replyableEvent } from "./swipeReply";

/** What a double tap on a message says, or takes back, as in Telegram and Telemat for Android. */
const REACTION = "❤️";
const WITHIN_MS = 300;
const NEAR_PX = 30;

/** On a phone, two taps on a message react to it; returns the undo. */
export function doubleTapToReact(): () => void {
    let last = { at: 0, x: 0, y: 0, tile: null as Element | null };

    const react = (tile: HTMLElement): void => {
        const event = replyableEvent(tile);
        const client = MatrixClientPeg.get();
        const room = event && client?.getRoom(event.getRoomId());
        if (!event || !client || !room) return;
        const own = room.relations
            .getChildEventsForEvent(event.getId()!, RelationType.Annotation, EventType.Reaction)
            ?.getRelations()
            .find(
                (reaction) =>
                    reaction.getSender() === client.getSafeUserId() &&
                    !reaction.isRedacted() &&
                    reaction.getRelation()?.key === REACTION,
            );
        navigator.vibrate?.(10);
        if (own) {
            void client.redactEvent(room.roomId, own.getId()!);
            return;
        }
        void client.sendEvent(room.roomId, EventType.Reaction, {
            "m.relates_to": { rel_type: RelationType.Annotation, event_id: event.getId()!, key: REACTION },
        });
    };

    const onEnd = (ev: TouchEvent): void => {
        const [touch] = ev.changedTouches;
        const target = ev.target;
        if (!isPhone() || ev.touches.length || !touch || !(target instanceof Element)) return;
        // What does something itself on a tap: links, pictures, buttons.
        const text = target.closest(".mx_EventTile_body");
        const tile =
            text && !target.closest("a, button, img, video, pre, [role='button']")
                ? target.closest<HTMLElement>(".mx_EventTile[data-event-id]")
                : null;
        const isSecond =
            tile === last.tile &&
            ev.timeStamp - last.at < WITHIN_MS &&
            Math.hypot(touch.clientX - last.x, touch.clientY - last.y) < NEAR_PX;
        last = { at: ev.timeStamp, x: touch.clientX, y: touch.clientY, tile };
        if (!tile || !isSecond) return;
        last.tile = null;
        // Or the browser zooms or selects the word.
        ev.preventDefault();
        react(tile);
    };

    document.addEventListener("touchend", onEnd);
    return () => document.removeEventListener("touchend", onEnd);
}
