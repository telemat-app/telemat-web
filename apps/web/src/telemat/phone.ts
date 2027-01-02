/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useSyncExternalStore } from "react";

/**
 * Screens narrow enough for the phone layout, like a phone's messenger: the chat list or one chat, full screen,
 * instead of the list beside the chat.
 */
export const PHONE_QUERY = "(max-width: 640px)";

const phoneMedia = (): MediaQueryList | undefined =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(PHONE_QUERY) : undefined;

/** Whether the screen is narrow enough for the phone layout now. */
export function isPhone(): boolean {
    return phoneMedia()?.matches ?? false;
}

/** Calls onChange when the screen enters or leaves the phone layout's width; returns the unsubscribe. */
export function watchPhone(onChange: () => void): () => void {
    const media = phoneMedia();
    media?.addEventListener?.("change", onChange);
    return () => media?.removeEventListener?.("change", onChange);
}

/**
 * Keeps the page above the on-screen keyboard where the browser lays it over the page (Safari on iPhones), so the
 * chat's name stays at the top and the composer just above the keyboard; returns the undo.
 */
export function fitAboveKeyboard(): () => void {
    const viewport = window.visualViewport;
    if (!viewport) return () => {};
    const root = document.documentElement;
    const fit = (): void => {
        // Not while the page is pinched larger, which also makes the visible part smaller.
        const covered = viewport.scale === 1 && isPhone() && window.innerHeight - viewport.height > 100;
        root.style.height = covered ? `${viewport.height}px` : "";
        if (covered) window.scrollTo(0, 0);
    };
    viewport.addEventListener("resize", fit);
    return () => {
        viewport.removeEventListener("resize", fit);
        root.style.height = "";
    };
}

const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_PX = 10;

/**
 * Opens the menus of messages, chats etc. on a long press on iPhones and iPads, whose Safari, unlike the other
 * browsers, never sends "contextmenu"; returns the undo.
 */
export function sendLongPressOnIos(): () => void {
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || /^Mac/.test(navigator.platform);
    if (!isIos || !navigator.maxTouchPoints) return () => {};

    let timer: number | undefined;
    let start: Touch | undefined;
    let pressed = false;
    const cancel = (): void => window.clearTimeout(timer);
    const onStart = (ev: TouchEvent): void => {
        cancel();
        pressed = false;
        const target = ev.target;
        // Text fields and links have Safari's own menus.
        if (ev.touches.length !== 1 || !(target instanceof Element)) return;
        if (target.closest("a, input, textarea, [contenteditable='true']")) return;
        const touch = (start = ev.touches[0]);
        timer = window.setTimeout(() => {
            const { clientX, clientY } = touch;
            // A handler that opened a menu prevents the default.
            pressed = !target.dispatchEvent(
                new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX, clientY }),
            );
        }, LONG_PRESS_MS);
    };
    const onMove = (ev: TouchEvent): void => {
        const touch = ev.touches[0];
        if (!start || Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > LONG_PRESS_MOVE_PX) {
            cancel();
        }
    };
    const onEnd = (ev: TouchEvent): void => {
        cancel();
        // Not a tap as well, which would close the menu or open what's under the finger.
        if (pressed && ev.cancelable) ev.preventDefault();
        pressed = false;
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: false });
    document.addEventListener("touchcancel", cancel);
    return () => {
        cancel();
        document.removeEventListener("touchstart", onStart);
        document.removeEventListener("touchmove", onMove);
        document.removeEventListener("touchend", onEnd);
        document.removeEventListener("touchcancel", cancel);
    };
}

/** Whether the screen is narrow enough for the phone layout, kept up to date. */
export function useIsPhone(): boolean {
    return useSyncExternalStore(watchPhone, isPhone, () => false);
}
