/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useSyncExternalStore } from "react";

let isAvailable = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
    if (value === isAvailable) return;
    isAvailable = value;
    listeners.forEach((onChange) => onChange());
}

/** Offers the update in a bar above the chat list, where it stays until it's done. */
export const showAppUpdate = (): void => set(true);
export const hideAppUpdate = (): void => set(false);

function subscribe(onChange: () => void): () => void {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
}

/** Whether there's a newer version of the app than the one that's running. */
export function useAppUpdate(): boolean {
    return useSyncExternalStore(subscribe, () => isAvailable);
}
