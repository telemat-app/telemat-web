/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { SDKContextClass } from "../contexts/SDKContextClass";
import { TimelineRenderingType } from "../contexts/RoomContext";
import dis from "../dispatcher/dispatcher";
import { MatrixClientPeg } from "../MatrixClientPeg";
import { isContentActionable } from "../utils/EventUtils";
import { isPhone } from "./phone";

/** The finger has to go this far sideways before the message follows it, and this far for the reply. */
const START_PX = 12;
const REPLY_PX = 56;
const MAX_PX = 80;
const BACK_MS = 160;

/** The message of a tile in the open chat, if it can be replied to. */
export function replyableEvent(tile: HTMLElement): MatrixEvent | undefined {
    const roomId = SDKContextClass.instance.roomViewStore.getRoomId();
    const room = roomId ? MatrixClientPeg.get()?.getRoom(roomId) : undefined;
    const event = room?.findEventById(tile.dataset.eventId ?? "");
    return event && room?.maySendMessage() && isContentActionable(event) ? event : undefined;
}

/** On a phone, a message swiped to the left is replied to, as in other messengers; returns the undo. */
export function swipeToReply(): () => void {
    let tile: HTMLElement | null = null;
    let event: MatrixEvent | undefined;
    let arrow: HTMLElement | undefined;
    let start = { x: 0, y: 0 };
    let dx = 0;

    const reset = (): void => {
        if (tile && arrow) {
            const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            tile.animate?.([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
                duration: reduced ? 0 : BACK_MS,
                easing: "ease-out",
            });
            tile.style.transform = "";
            tile.classList.remove("mx_TelematSwiped");
        }
        arrow?.remove();
        arrow = undefined;
        tile = null;
        event = undefined;
        dx = 0;
    };

    const onStart = (ev: TouchEvent): void => {
        reset();
        const target = ev.target;
        if (!isPhone() || ev.touches.length !== 1 || !(target instanceof Element)) return;
        // What moves sideways itself: code, tables, the position in a voice message.
        if (target.closest("input, pre, table, textarea, [contenteditable='true'], .mx_LocationBody_map")) return;
        tile = target.closest<HTMLElement>(":is(.mx_RoomView, .mx_ThreadView) .mx_EventTile[data-event-id]");
        start = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
    };

    const onMove = (ev: TouchEvent): void => {
        if (!tile) return;
        const x = ev.touches[0].clientX - start.x;
        const y = Math.abs(ev.touches[0].clientY - start.y);
        if (!arrow) {
            if (ev.touches.length !== 1 || x > START_PX || (y > START_PX && y >= -x)) return void (tile = null);
            if (-x < START_PX || -x < y * 1.5) return;
            event = replyableEvent(tile);
            if (!event) return void (tile = null);
            arrow = document.createElement("div");
            arrow.className = "mx_TelematSwipeReply";
            tile.append(arrow);
            tile.classList.add("mx_TelematSwiped");
        }
        const wasFar = -dx >= REPLY_PX;
        dx = Math.max(-MAX_PX, Math.min(0, x + START_PX));
        const isFar = -dx >= REPLY_PX;
        if (isFar && !wasFar) navigator.vibrate?.(10);
        arrow.classList.toggle("mx_TelematSwipeReply_ready", isFar);
        arrow.style.opacity = `${Math.min(1, -dx / REPLY_PX)}`;
        tile.style.transform = `translateX(${dx}px)`;
    };

    const onEnd = (): void => {
        const replied = -dx >= REPLY_PX ? event : undefined;
        const context = tile?.closest(".mx_ThreadView") ? TimelineRenderingType.Thread : TimelineRenderingType.Room;
        reset();
        if (replied) dis.dispatch({ action: "reply_to_event", event: replied, context });
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    return () => {
        reset();
        document.removeEventListener("touchstart", onStart);
        document.removeEventListener("touchmove", onMove);
        document.removeEventListener("touchend", onEnd);
        document.removeEventListener("touchcancel", reset);
    };
}
