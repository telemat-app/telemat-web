/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/*
 * Shows the screen as it was when the app was last used, until the app is there. Loaded on its own, before the app's
 * bundles: what's kept is written by src/telemat/lastScreen.ts.
 */
(function () {
    const KEY = "telemat_last_screen";
    const RELOAD_MAX_AGE_MS = 60 * 1000;
    const OPEN_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
    const TIMEOUT_MS = 20 * 1000;
    // The app is there, but the chat has nothing to show, or its messages take long.
    const EMPTY_TIMEOUT_MS = 4 * 1000;
    // An opening usually takes less, and then nothing needs to turn.
    const SPINNER_AFTER_MS = 3 * 1000;

    const prefixOf = (tab) => (tab ? "ns:" + tab + ":" : "");

    /*
     * A tab that the phone closed couldn't say so, and would count as running for up to 15 seconds. A running tab holds
     * a lock of the browser (see src/utils/SessionLock.ts), so one without it is gone.
     */
    function forgetClosedTabs() {
        if (!navigator.locks) return;
        navigator.locks.query().then(
            ({ held }) => {
                const running = new Set(held.map((lock) => lock.name));
                const LOCK = "react_sdk_session_lock_";
                for (const key of Object.keys(localStorage)) {
                    if (!key.endsWith(LOCK + "alive")) continue;
                    const prefix = key.slice(0, -"alive".length);
                    const id = localStorage.getItem(key);
                    if (running.has("telemat_tab_" + id) || localStorage.getItem(prefix + "owner") !== id) continue;
                    for (const name of ["ping", "owner", "alive"]) localStorage.removeItem(prefix + name);
                }
            },
            () => {},
        );
    }

    /** The account the app opens with (see src/utils/TabStorage.ts), if it's signed in. */
    function openingUser() {
        const tab = sessionStorage.getItem("telemat_tab");
        if (tab !== null) return localStorage.getItem(prefixOf(tab) + "mx_user_id");
        const root = localStorage.getItem("mx_user_id");
        const current = localStorage.getItem("ns:-current") || root;
        if (current === root) return root;
        const accounts = Object.entries(JSON.parse(localStorage.getItem("ns:-accounts") || "{}"));
        const own = accounts.find(([, account]) => account.userId === current);
        return own ? localStorage.getItem(prefixOf(own[0]) + "mx_user_id") : null;
    }

    const read = (request) =>
        new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

    /** The screen kept when the app was last put away. */
    async function keptScreen(userId) {
        const request = indexedDB.open(KEY, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("screens");
        const db = await read(request);
        try {
            const store = db.transaction("screens").objectStore("screens");
            const [key, kept] = await Promise.all([read(store.get("key")), read(store.get(userId))]);
            if (!key || !kept || Date.now() - kept.time > OPEN_MAX_AGE_MS) return null;
            const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: kept.iv }, key, kept.data);
            return JSON.parse(new TextDecoder().decode(data));
        } finally {
            db.close();
        }
    }

    const root = document.documentElement;
    const app = document.getElementById("matrixchat");

    /** Whether the app shows its chats, or something else than them, e.g. a sign-in or an error. */
    let appSince = 0;
    function isReady(hash) {
        if (!app.firstElementChild || app.querySelector(".mx_MatrixChat_splash, .mx_LoginSplashView")) return false;
        if (!app.querySelector(".mx_MatrixChat_wrapper")) return true;
        appSince = appSince || Date.now();
        if (Date.now() - appSince > EMPTY_TIMEOUT_MS) return true;
        return !!app.querySelector(
            (location.hash || hash || "").startsWith("#/room/") ? ".mx_EventTile" : '.mx_RoomListPanel [role="option"]',
        );
    }

    function showScreen(saved, reloading) {
        root.style.backgroundColor = saved.background;
        if (saved.accent) root.dataset.accent = saved.accent;
        if (saved.rootStyle) root.style.cssText += ";" + saved.rootStyle;
        if (saved.bodyStyle) document.body.style.cssText = saved.bodyStyle;
        for (const name of saved.bodyClass.split(/\s+/)) {
            if (name.startsWith("cpd-theme-")) document.body.classList.add(name);
        }

        const screen = document.createElement("div");
        screen.className = "mx_TelematLastScreen";
        screen.setAttribute("aria-hidden", "true");
        screen.style.cssText = "position:fixed;inset:0;z-index:3000;overflow:hidden;visibility:hidden";
        screen.style.backgroundColor = saved.background;
        // Only what's in it is inert: the picture itself takes the taps, or they'd reach what's hidden under it, e.g.
        // the "Sign out" of the app's starting screen.
        const picture = document.createElement("div");
        picture.inert = true;
        picture.style.cssText = "position:absolute;inset:0";
        picture.innerHTML = saved.html;
        screen.append(picture);
        const spinner = document.createElement("div");
        spinner.className = "mx_TelematPull mx_TelematPull_refreshing";
        spinner.style.top = "72px";
        // Over notices, too.
        spinner.style.zIndex = "1000";
        spinner.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M17.5 2.5V7H13"/></svg>';
        setTimeout(() => screen.append(spinner), reloading ? 0 : SPINNER_AFTER_MS);
        document.body.append(screen);

        const show = () => {
            for (const element of screen.querySelectorAll("[data-scroll-top], [data-scroll-left]")) {
                element.scrollTop = Number(element.getAttribute("data-scroll-top"));
                element.scrollLeft = Number(element.getAttribute("data-scroll-left"));
            }
            screen.style.visibility = "";
        };
        const theme = [...document.querySelectorAll("link[data-mx-theme]")].find(
            (link) => link.dataset.mxTheme === saved.theme,
        );
        if (theme) {
            theme.addEventListener("load", show, { once: true });
            theme.disabled = false;
            // Loaded already, e.g. by Firefox, which doesn't wait for it to be enabled.
            if (theme.sheet) show();
        } else {
            show();
        }

        // A chat tapped before the app is there: it opens with that chat.
        const onClick = (event) => {
            if (app.contains(event.target)) return;
            // The innermost first: a person's row has one for each of their chats.
            for (const row of [...screen.querySelectorAll("[data-telemat-room]")].reverse()) {
                const box = row.getBoundingClientRect();
                if (event.clientX < box.left || event.clientX > box.right) continue;
                if (event.clientY < box.top || event.clientY > box.bottom) continue;
                row.style.backgroundColor = "var(--cpd-color-bg-action-tertiary-hovered)";
                location.hash = "#/room/" + row.getAttribute("data-telemat-room");
                appSince = 0;
                return;
            }
        };
        document.addEventListener("click", onClick, true);

        const start = Date.now();
        const timer = setInterval(() => {
            if (!isReady(saved.hash) && Date.now() - start < TIMEOUT_MS) return;
            clearInterval(timer);
            document.removeEventListener("click", onClick, true);
            root.style.backgroundColor = "";
            // Once the app has been drawn under it.
            requestAnimationFrame(() => requestAnimationFrame(() => screen.remove()));
            // No frames are drawn in a hidden tab.
            setTimeout(() => screen.remove(), 500);
        }, 50);
    }

    try {
        forgetClosedTabs();
    } catch (e) {
        console.warn("Telemat: couldn't look for closed tabs", e);
    }
    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
        sessionStorage.removeItem(KEY);
        const navigation = performance.getEntriesByType("navigation")[0];
        const userId = openingUser();
        if (!userId || !navigation) return;
        if (navigation.type === "reload") {
            // The tab may have changed to another account meanwhile.
            if (!saved || saved.userId !== userId || Date.now() - saved.time > RELOAD_MAX_AGE_MS) return;
            if ((sessionStorage.getItem("telemat_tab") || "") === saved.tab) showScreen(saved, true);
            return;
        }
        // E.g. the return from a sign-in.
        if (location.search) return;
        // The colour at once, the rest takes a moment to read.
        const background = localStorage.getItem("telemat_background");
        if (background) root.style.backgroundColor = background;
        keptScreen(userId)
            .then((kept) => {
                // Opened with a link to something else.
                const elsewhere = kept && location.hash && location.hash !== kept.hash;
                if (!kept || elsewhere || isReady(kept.hash)) root.style.backgroundColor = "";
                else showScreen(kept, false);
            })
            .catch((e) => {
                root.style.backgroundColor = "";
                console.warn("Telemat: couldn't show the kept screen", e);
            });
    } catch (e) {
        console.warn("Telemat: couldn't show the last screen", e);
    }
})();
