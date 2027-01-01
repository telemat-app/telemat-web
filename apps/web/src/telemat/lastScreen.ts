/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import { tabNamespace } from "../utils/TabStorage";

/**
 * While the page loads, the screen is as it was instead of empty: a picture of it is kept in the tab's sessionStorage
 * for a reload, and on the device, encrypted, for the next opening; res/telemat-last-screen.js shows it until the app
 * is there.
 */
export const LAST_SCREEN_KEY = "telemat_last_screen";
/** Longer than any usual screen, and well within what sessionStorage takes. */
const MAX_LENGTH = 2 * 1000 * 1000;
/** Pictures larger than this are left out of what's kept for the next opening. */
const MAX_PICTURE_BYTES = 200 * 1000;
const PRELOAD_TIMEOUT_MS = 30 * 1000;

interface LastScreen {
    html: string;
    userId: string;
    tab: string;
    time: number;
    hash: string;
    theme?: string;
    accent?: string;
    rootStyle: string | null;
    bodyStyle: string | null;
    bodyClass: string;
    background: string;
}

/** The pictures on the screen, by address, as they can't be loaded before the app is there. */
const pictures = new Map<string, Promise<string | undefined>>();

function isOnScreen(element: Element): boolean {
    const { top, bottom, left, right, width } = element.getBoundingClientRect();
    return width > 0 && bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth;
}

async function loadPicture(url: string): Promise<string | undefined> {
    const response = await fetch(url);
    const blob = await response.blob();
    if (!response.ok || !blob.type.startsWith("image/") || blob.size > MAX_PICTURE_BYTES) return undefined;
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/** The screen as it is, or undefined if it isn't the chats, e.g. a sign-in; with its pictures' addresses noted. */
function capture(): { screen: LastScreen; copy: HTMLElement; onScreen: Map<Element, string> } | undefined {
    const app = document.getElementById("matrixchat");
    const userId = localStorage.getItem("mx_user_id");
    if (!userId || !app?.querySelector(".mx_MatrixChat_wrapper")) return undefined;

    const copy = app.cloneNode(true) as HTMLElement;
    const elements = app.querySelectorAll("*");
    const copies = copy.querySelectorAll("*");
    const onScreen = new Map<Element, string>();
    elements.forEach((element, i) => {
        if (element.scrollTop) copies[i].setAttribute("data-scroll-top", `${Math.round(element.scrollTop)}`);
        if (element.scrollLeft) copies[i].setAttribute("data-scroll-left", `${Math.round(element.scrollLeft)}`);
        if (element instanceof HTMLImageElement && /^(https?|blob):/.test(element.src) && isOnScreen(element)) {
            onScreen.set(copies[i], element.src);
        }
    });
    copies.forEach((element) => {
        if (element.matches("iframe, audio, script")) return element.remove();
        // An SVG's parts refer to each other.
        if (!element.closest("svg")) element.removeAttribute("id");
        if (element.matches("video")) element.removeAttribute("autoplay");
        // Gone with the page.
        if (element.getAttribute("src")?.startsWith("blob:")) element.removeAttribute("src");
    });

    const theme = [...document.querySelectorAll<HTMLLinkElement>("link[data-mx-theme]")].find((l) => !l.disabled);
    const screen = {
        html: copy.innerHTML,
        userId,
        tab: tabNamespace(),
        time: Date.now(),
        hash: window.location.hash,
        theme: theme?.dataset.mxTheme,
        accent: document.documentElement.dataset.accent,
        rootStyle: document.documentElement.getAttribute("style"),
        bodyStyle: document.body.getAttribute("style"),
        bodyClass: document.body.className,
        background: getComputedStyle(document.body).backgroundColor,
    };
    return { screen, copy, onScreen };
}

function saveForReload(): void {
    try {
        sessionStorage.removeItem(LAST_SCREEN_KEY);
        const screen = capture()?.screen;
        if (!screen || screen.html.length > MAX_LENGTH) return;
        sessionStorage.setItem(LAST_SCREEN_KEY, JSON.stringify(screen));
    } catch (e) {
        logger.warn("Telemat: couldn't keep the last screen", e);
    }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function openScreens(): Promise<IDBDatabase> {
    const req = window.indexedDB.open(LAST_SCREEN_KEY, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("screens");
    return request(req);
}

/** Keeps the screen for the next opening, when the app is put away: a phone may close it any time after that. */
export async function saveForOpening(): Promise<void> {
    // Nothing is kept while there's still the last picture instead of the app.
    if (document.querySelector(".mx_TelematLastScreen")) return;
    const captured = capture();
    if (!captured) return;
    const { screen, copy, onScreen } = captured;
    for (const url of pictures.keys()) if (![...onScreen.values()].includes(url)) pictures.delete(url);
    await Promise.all(
        [...copy.querySelectorAll("img")].map(async (img) => {
            const url = onScreen.get(img);
            if (url && !pictures.has(url))
                pictures.set(
                    url,
                    loadPicture(url).catch(() => undefined),
                );
            const picture = url && (await pictures.get(url));
            if (picture) img.src = picture;
            else if (/^(https?|blob):/.test(img.getAttribute("src") ?? "") || url) img.style.visibility = "hidden";
            if (!picture && img.style.visibility) img.removeAttribute("src");
            img.removeAttribute("srcset");
        }),
    );
    screen.html = copy.innerHTML;
    if (screen.html.length > MAX_LENGTH * 2) return;

    const db = await openScreens();
    try {
        const store = (mode: IDBTransactionMode): IDBObjectStore =>
            db.transaction("screens", mode).objectStore("screens");
        let key = await request<CryptoKey | undefined>(store("readonly").get("key"));
        if (!key) {
            key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
            await request(store("readwrite").put(key, "key"));
        }
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const text = new TextEncoder().encode(JSON.stringify(screen));
        const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, text);
        // Signed out meanwhile.
        if (localStorage.getItem("mx_user_id") !== screen.userId) return;
        await request(store("readwrite").put({ iv, data, time: screen.time }, screen.userId));
        localStorage.setItem("telemat_background", screen.background);
    } finally {
        db.close();
    }
}

/** Deletes the screen kept for the next opening, when the account is signed out. */
export function forgetLastScreen(): void {
    const userId = localStorage.getItem("mx_user_id");
    if (!userId || !window.indexedDB) return;
    void (async () => {
        const db = await openScreens();
        try {
            await request(db.transaction("screens", "readwrite").objectStore("screens").delete(userId));
        } finally {
            db.close();
        }
    })().catch((e) => logger.warn("Telemat: couldn't delete the last screen", e));
}

/** Keeps the screen for when the page is loaded again or the app opened; returns the undo. */
export function keepLastScreen(): () => void {
    const onVisibility = (): void => {
        if (document.visibilityState !== "hidden") return;
        saveForOpening().catch((e) => logger.warn("Telemat: couldn't keep the last screen", e));
    };
    window.addEventListener("pagehide", saveForReload);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
        window.removeEventListener("pagehide", saveForReload);
        document.removeEventListener("visibilitychange", onVisibility);
    };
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
