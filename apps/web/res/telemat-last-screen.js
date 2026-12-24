/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/*
 * Shows the screen as it was before the page was loaded again, until the app is there. Loaded on its own, before the
 * app's bundles: what's kept is written by src/telemat/lastScreen.ts.
 */
(function () {
    const KEY = "telemat_last_screen";
    const MAX_AGE_MS = 60 * 1000;
    const TIMEOUT_MS = 20 * 1000;
    // The app is there, but the chat has nothing to show, or its messages take long.
    const EMPTY_TIMEOUT_MS = 4 * 1000;

    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
        sessionStorage.removeItem(KEY);
        const navigation = performance.getEntriesByType("navigation")[0];
        if (!saved || !navigation || navigation.type !== "reload" || Date.now() - saved.time > MAX_AGE_MS) return;
        // Signed out meanwhile, or the tab changed to another account (see src/utils/TabStorage.ts).
        const tab = sessionStorage.getItem("telemat_tab") || "";
        if (tab !== saved.tab) return;
        if (localStorage.getItem((tab ? "ns:" + tab + ":" : "") + "mx_user_id") !== saved.userId) return;

        const root = document.documentElement;
        root.style.backgroundColor = saved.background;
        if (saved.rootStyle) root.style.cssText += ";" + saved.rootStyle;
        if (saved.bodyStyle) document.body.style.cssText = saved.bodyStyle;
        for (const name of saved.bodyClass.split(/\s+/)) {
            if (name.startsWith("cpd-theme-")) document.body.classList.add(name);
        }

        const screen = document.createElement("div");
        screen.className = "mx_TelematLastScreen";
        screen.setAttribute("aria-hidden", "true");
        screen.inert = true;
        screen.style.cssText = "position:fixed;inset:0;z-index:3000;overflow:hidden;visibility:hidden";
        screen.style.backgroundColor = saved.background;
        screen.innerHTML = saved.html;
        const spinner = document.createElement("div");
        spinner.className = "mx_TelematPull mx_TelematPull_refreshing";
        spinner.style.top = "72px";
        // Over notices, too.
        spinner.style.zIndex = "1000";
        spinner.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M17.5 2.5V7H13"/></svg>';
        screen.append(spinner);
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

        const start = Date.now();
        let appSince = 0;
        const isReady = () => {
            const app = document.getElementById("matrixchat");
            if (!app.firstElementChild || app.querySelector(".mx_MatrixChat_splash, .mx_LoginSplashView")) return false;
            // Something else than the chats, e.g. a sign-in or an error.
            if (!app.querySelector(".mx_MatrixChat_wrapper")) return true;
            appSince = appSince || Date.now();
            if (Date.now() - appSince > EMPTY_TIMEOUT_MS) return true;
            return !!app.querySelector(
                location.hash.startsWith("#/room/") ? ".mx_EventTile" : '.mx_RoomListPanel [role="option"]',
            );
        };
        const timer = setInterval(() => {
            if (!isReady() && Date.now() - start < TIMEOUT_MS) return;
            clearInterval(timer);
            root.style.backgroundColor = "";
            // Once the app has been drawn under it.
            requestAnimationFrame(() => requestAnimationFrame(() => screen.remove()));
            // No frames are drawn in a hidden tab.
            setTimeout(() => screen.remove(), 500);
        }, 50);
    } catch (e) {
        console.warn("Telemat: couldn't show the last screen", e);
    }
})();
