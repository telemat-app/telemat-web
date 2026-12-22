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
    media?.addEventListener("change", onChange);
    return () => media?.removeEventListener("change", onChange);
}

/** Whether the screen is narrow enough for the phone layout, kept up to date. */
export function useIsPhone(): boolean {
    return useSyncExternalStore(watchPhone, isPhone, () => false);
}
