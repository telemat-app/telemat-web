/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import { tabNamespace } from "../utils/TabStorage";

/**
 * While the page loads again, the screen stays as it was instead of going empty: a picture of it is kept in the tab's
 * sessionStorage, and res/telemat-last-screen.js shows it until the app is there again.
 */
export const LAST_SCREEN_KEY = "telemat_last_screen";
/** Longer than any usual screen, and well within what sessionStorage takes. */
const MAX_LENGTH = 2 * 1000 * 1000;
const PRELOAD_TIMEOUT_MS = 30 * 1000;

function save(): void {
    try {
        sessionStorage.removeItem(LAST_SCREEN_KEY);
        const app = document.getElementById("matrixchat");
        const userId = localStorage.getItem("mx_user_id");
        // Only the chats, not e.g. a sign-in.
        if (!userId || !app?.querySelector(".mx_MatrixChat_wrapper")) return;

        const copy = app.cloneNode(true) as HTMLElement;
        const elements = app.querySelectorAll("*");
        const copies = copy.querySelectorAll("*");
        elements.forEach((element, i) => {
            if (element.scrollTop) copies[i].setAttribute("data-scroll-top", `${Math.round(element.scrollTop)}`);
            if (element.scrollLeft) copies[i].setAttribute("data-scroll-left", `${Math.round(element.scrollLeft)}`);
        });
        copies.forEach((element) => {
            if (element.matches("iframe, audio, script")) return element.remove();
            // An SVG's parts refer to each other.
            if (!element.closest("svg")) element.removeAttribute("id");
            if (element.matches("video")) element.removeAttribute("autoplay");
            // Gone with the page.
            if (element.getAttribute("src")?.startsWith("blob:")) element.removeAttribute("src");
        });
        const html = copy.innerHTML;
        if (html.length > MAX_LENGTH) return;

        const theme = [...document.querySelectorAll<HTMLLinkElement>("link[data-mx-theme]")].find((l) => !l.disabled);
        sessionStorage.setItem(
            LAST_SCREEN_KEY,
            JSON.stringify({
                html,
                userId,
                tab: tabNamespace(),
                time: Date.now(),
                theme: theme?.dataset.mxTheme,
                rootStyle: document.documentElement.getAttribute("style"),
                bodyStyle: document.body.getAttribute("style"),
                bodyClass: document.body.className,
                background: getComputedStyle(document.body).backgroundColor,
            }),
        );
    } catch (e) {
        logger.warn("Telemat: couldn't keep the last screen", e);
    }
}

/** Keeps the screen for when the page is loaded again; returns the undo. */
export function keepLastScreen(): () => void {
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
}

/** Fetches the newest version of the app into the browser's cache, so that loading the page again takes no time. */
export async function preloadApp(): Promise<void> {
    try {
        const signal = AbortSignal.timeout(PRELOAD_TIMEOUT_MS);
        const response = await fetch(window.location.pathname, { cache: "reload", signal });
        if (!response.ok) return;
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        const current = document.querySelector<HTMLLinkElement>("link[data-mx-theme]:not([disabled])");
        const files = [...page.querySelectorAll("script[src], link[rel=stylesheet]")]
            .filter((e) => !e.hasAttribute("data-mx-theme") || e.getAttribute("title") === current?.title)
            .map((e) => e.getAttribute("src") ?? e.getAttribute("href"))
            .filter((file): file is string => !!file);
        await Promise.all(files.map(async (file) => (await fetch(file, { signal })).arrayBuffer()));
    } catch (e) {
        logger.warn("Telemat: couldn't fetch the new version ahead", e);
    }
}
