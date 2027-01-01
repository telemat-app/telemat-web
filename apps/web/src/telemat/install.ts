/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { useSyncExternalStore } from "react";

/** Chrome's, Edge's and Samsung Internet's offer to install the page as an app; the other browsers have none. */
interface InstallPromptEvent extends Event {
    prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * How this browser adds Telemat to the home screen: by asking right away, or by the steps in its own menu, which pages
 * can't open. Null where it can't be, or is already.
 */
export type InstallWay = "ask" | "ios" | "firefox" | null;

const HIDDEN_KEY = "telemat_install_hidden";
// Set by the installed app, which shares its storage with the browser on Android.
const INSTALLED_KEY = "telemat_installed";

let offer: InstallPromptEvent | undefined;
let isInstalled = false;
const listeners = new Set<() => void>();
const changed = (): void => listeners.forEach((onChange) => onChange());

/** Keeps the browser's offer for Telemat's own button. It comes once, soon after the page loads, so call this early. */
export function watchInstall(): void {
    if (isApp()) setInstalled(true);
    window.addEventListener("beforeinstallprompt", (ev) => {
        ev.preventDefault();
        offer = ev as InstallPromptEvent;
        // It's only offered while it isn't installed, so it was removed since.
        setInstalled(false);
        changed();
    });
    window.addEventListener("appinstalled", () => {
        offer = undefined;
        setInstalled(true);
        changed();
    });
}

function setInstalled(installed: boolean): void {
    isInstalled = installed;
    if (installed) localStorage.setItem(INSTALLED_KEY, "true");
    else localStorage.removeItem(INSTALLED_KEY);
}

/** Said by the user, where the browser can't tell, e.g. Firefox or with the Android app. */
export function alreadyInstalled(): void {
    setInstalled(true);
    changed();
}

/** Whether this is the installed app rather than a browser's tab. */
function isApp(): boolean {
    return (
        !!window.matchMedia?.("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
}

export function installWay(): InstallWay {
    if (isInstalled || localStorage.getItem(INSTALLED_KEY) || isApp()) return null;
    if (offer) return "ask";
    const { userAgent, maxTouchPoints } = navigator;
    // iPads call themselves Macs.
    if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "ios";
    if (/Android/.test(userAgent) && /Firefox/.test(userAgent)) return "firefox";
    return null;
}

/** Shows the browser's own question. */
export async function askToInstall(): Promise<void> {
    const event = offer;
    if (!event) return;
    // It can be shown once; the browser sends another one if it may be asked again.
    offer = undefined;
    try {
        await event.prompt();
    } finally {
        changed();
    }
}

export function subscribeToInstall(onChange: () => void): () => void {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
}

export function useInstallWay(): InstallWay {
    return useSyncExternalStore(subscribeToInstall, installWay);
}

/** Whether the bar offering it was closed on this device; the menu under one's picture keeps the entry. */
export const isInstallBarHidden = (): boolean => localStorage.getItem(HIDDEN_KEY) !== null;
export function hideInstallBar(): void {
    localStorage.setItem(HIDDEN_KEY, "true");
    changed();
}
export const useInstallBarHidden = (): boolean => useSyncExternalStore(subscribeToInstall, isInstallBarHidden);
