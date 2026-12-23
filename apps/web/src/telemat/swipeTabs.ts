/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { isPhone } from "./phone";

/** The finger has to go this far sideways before the list follows it, and this much of the width to change the tab. */
const START_PX = 12;
const CHANGE_FRACTION = 0.25;
/** Or it's a quick flick, at least this fast. */
const FLICK_PX_PER_MS = 0.5;
const SLIDE_MS = 180;

/** The tabs above the chat list, in order, without the button that makes a community. */
function tabButtons(): HTMLElement[] {
    const buttons = document.querySelectorAll<HTMLElement>(
        ".mx_SpacePanel .mx_SpaceItem:not(.mx_SpaceItem_new) > .mx_SpaceButton",
    );
    // Not the communities inside others, which the row of tabs hides.
    return [...buttons].filter((button) => !button.parentElement?.parentElement?.closest(".mx_SpaceItem"));
}

/**
 * On a phone, a sideways swipe on the chat list goes to the next or the previous tab, the list following the finger,
 * like in Telemat for Android; returns the undo.
 */
export function swipeBetweenTabs(): () => void {
    let list: HTMLElement | null = null;
    let start = { x: 0, y: 0, at: 0 };
    let dx = 0;
    let swiping = false;

    const slide = (element: HTMLElement, from: number, to: number): Animation | undefined =>
        element.animate?.([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
            duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : SLIDE_MS,
            easing: "ease-out",
        });

    const reset = (): void => {
        if (list) list.style.transform = "";
        list = null;
        dx = 0;
        swiping = false;
    };

    const onStart = (ev: TouchEvent): void => {
        reset();
        const target = ev.target;
        if (!isPhone() || ev.touches.length !== 1 || !(target instanceof Element)) return;
        // The rows of accounts and filters scroll sideways themselves.
        if (target.closest("input, .mx_TelematAccountChips, .mx_TelematChatFilters")) return;
        list = target.closest<HTMLElement>(".mx_RoomListPanel");
        const touch = ev.touches[0];
        start = { x: touch.clientX, y: touch.clientY, at: ev.timeStamp };
    };

    const onMove = (ev: TouchEvent): void => {
        if (!list) return;
        const touch = ev.touches[0];
        dx = touch.clientX - start.x;
        const dy = Math.abs(touch.clientY - start.y);
        if (!swiping) {
            if (ev.touches.length !== 1 || (dy > START_PX && dy >= Math.abs(dx))) return reset();
            if (Math.abs(dx) < START_PX || Math.abs(dx) < dy * 1.5) return;
            swiping = true;
        }
        const tabs = tabButtons();
        const current = tabs.findIndex((tab) => tab.classList.contains("mx_SpaceButton_active"));
        // Harder to pull where there's no tab.
        const hasNext = current !== -1 && !!tabs[current + (dx < 0 ? 1 : -1)];
        list.style.transform = `translateX(${hasNext ? dx : dx / 5}px)`;
    };

    const onEnd = (ev: TouchEvent): void => {
        if (!list || !swiping) return reset();
        const element = list;
        const moved = dx;
        const width = element.clientWidth || window.innerWidth;
        const speed = Math.abs(moved) / Math.max(1, ev.timeStamp - start.at);
        reset();

        const tabs = tabButtons();
        const current = tabs.findIndex((tab) => tab.classList.contains("mx_SpaceButton_active"));
        const next = current === -1 ? undefined : tabs[current + (moved < 0 ? 1 : -1)];
        if (!next) {
            slide(element, moved / 5, 0);
        } else if (Math.abs(moved) > width * CHANGE_FRACTION || speed > FLICK_PX_PER_MS) {
            next.click();
            next.scrollIntoView?.({ block: "nearest", inline: "center", behavior: "smooth" });
            slide(element, moved < 0 ? width + moved : moved - width, 0);
        } else {
            slide(element, moved, 0);
        }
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
