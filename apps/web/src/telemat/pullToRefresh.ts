/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { ClientEvent, type MatrixClient, SyncState } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import ContentMessages from "../ContentMessages";
import { MatrixClientPeg } from "../MatrixClientPeg";
import PlatformPeg from "../PlatformPeg";
import { SDKContextClass } from "../contexts/SDKContextClass.ts";
import { CallStore } from "../stores/CallStore";
import { preloadApp } from "./lastScreen";
import { isPhone } from "./phone";

/** The finger has to go this far down before the arrow follows it, and the arrow this far to refresh. */
const START_PX = 12;
const REFRESH_PX = 64;
const MAX_PX = 96;
const REFRESH_TIMEOUT_MS = 10 * 1000;
/** A refresh that's done at once would look like nothing happened. */
const MIN_REFRESH_MS = 700;

const ARROW =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M17.5 2.5V7H13"/></svg>';

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The parts of the SDK's sync that it has no public way to restart. */
interface RestartableSync {
    abortController?: AbortController;
}

/** Asks the server for news now, giving up on a request that may be stuck, e.g. after the phone slept. */
export async function syncNow(client: MatrixClient): Promise<void> {
    // The first sync can be long: starting it again would only make it longer.
    if (!client.isInitialSyncComplete()) return;
    const synced = new Promise<void>((resolve) => {
        const onSync = (state: SyncState): void => {
            if (state !== SyncState.Syncing) return;
            client.off(ClientEvent.Sync, onSync);
            resolve();
        };
        client.on(ClientEvent.Sync, onSync);
        setTimeout(() => {
            client.off(ClientEvent.Sync, onSync);
            resolve();
        }, REFRESH_TIMEOUT_MS);
    });
    if (client.getSyncState() === SyncState.Syncing) {
        const sync = (client as unknown as { syncApi?: RestartableSync }).syncApi;
        const stuck = sync?.abortController;
        if (sync && stuck) {
            sync.abortController = new AbortController();
            stuck.abort();
            // Until the SDK has noticed, there's nothing to retry.
            await wait(50);
        }
    }
    client.retryImmediately();
    await synced;
}

/** Loads the page again if there's a newer version of the app, unless that would break off a call or an upload. */
async function updateApp(): Promise<void> {
    if (
        CallStore.instance.connectedCalls.size > 0 ||
        SDKContextClass.instance.legacyCallHandler.getAllActiveCalls().length > 0 ||
        ContentMessages.sharedInstance().getCurrentUploads().length > 0
    ) {
        return;
    }
    const platform = PlatformPeg.get();
    const response = await fetch("version", { cache: "no-store", signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS) });
    if (!platform || !response.ok) return;
    const newest = (await response.text()).trim().replace(/^v/, "");
    if (newest && newest !== (await platform.getAppVersion()).replace(/^v/, "")) {
        await preloadApp();
        platform.reload();
    }
}

async function refresh(): Promise<void> {
    const client = MatrixClientPeg.get();
    const done = Promise.all([client && syncNow(client), updateApp()]);
    await Promise.all([done.catch((e) => logger.warn("Telemat: refresh failed", e)), wait(MIN_REFRESH_MS)]);
}

/** Whether something between the touched element and the list is scrolled down, so that a pull scrolls it back up. */
function isScrolled(from: Element, list: Element): boolean {
    for (let element: Element | null = from; element; element = element.parentElement) {
        if (element.scrollTop > 0) return true;
        if (element === list) break;
    }
    return false;
}

/** On a phone, pulling the chat list down at its top refreshes it, like in Telemat for Android; returns the undo. */
export function pullToRefresh(onRefresh: () => Promise<void> = refresh): () => void {
    let list: Element | null = null;
    let start = { x: 0, y: 0 };
    let pulled = 0;
    let indicator: HTMLElement | null = null;
    let refreshing = false;

    const hide = (): void => {
        indicator?.remove();
        indicator = null;
    };

    const reset = (): void => {
        list = null;
        pulled = 0;
        if (!refreshing) hide();
    };

    const show = (top: number): void => {
        if (!indicator) {
            indicator = document.createElement("div");
            indicator.className = "mx_TelematPull";
            indicator.innerHTML = ARROW;
            document.body.append(indicator);
        }
        indicator.style.top = `${top - 40}px`;
        indicator.style.transform = `translateY(${pulled}px) rotate(${pulled * 3}deg)`;
        indicator.style.opacity = `${Math.min(1, pulled / REFRESH_PX)}`;
    };

    const onStart = (ev: TouchEvent): void => {
        if (refreshing) return;
        reset();
        const target = ev.target;
        if (!isPhone() || ev.touches.length !== 1 || !(target instanceof Element)) return;
        const panel = target.closest(".mx_RoomListPanel");
        if (!panel || isScrolled(target, panel)) return;
        list = panel;
        start = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
    };

    const onMove = (ev: TouchEvent): void => {
        if (!list || refreshing) return;
        const dx = Math.abs(ev.touches[0].clientX - start.x);
        const dy = ev.touches[0].clientY - start.y;
        if (!indicator) {
            // Sideways is for the tabs (see swipeTabs), and up scrolls the list.
            if (ev.touches.length !== 1 || dy < -START_PX || (dx > START_PX && dx >= dy)) return reset();
            if (dy < START_PX) return;
        }
        // Slower than the finger, as if on a spring.
        pulled = Math.min(MAX_PX, Math.max(0, (dy - START_PX) / 2));
        show(list.getBoundingClientRect().top);
    };

    const onEnd = async (): Promise<void> => {
        if (refreshing) return;
        if (!indicator || pulled < REFRESH_PX) return reset();
        refreshing = true;
        indicator.classList.add("mx_TelematPull_refreshing");
        indicator.setAttribute("role", "status");
        indicator.setAttribute("aria-label", "Refreshing");
        try {
            await onRefresh();
        } finally {
            refreshing = false;
            reset();
        }
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    return () => {
        hide();
        document.removeEventListener("touchstart", onStart);
        document.removeEventListener("touchmove", onMove);
        document.removeEventListener("touchend", onEnd);
        document.removeEventListener("touchcancel", reset);
    };
}
