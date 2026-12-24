// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { keepLastScreen, LAST_SCREEN_KEY } from "./lastScreen";

describe("keepLastScreen", () => {
    let undo: () => void;
    const leave = (): any => {
        window.dispatchEvent(new Event("pagehide"));
        return JSON.parse(sessionStorage.getItem(LAST_SCREEN_KEY) ?? "null");
    };

    beforeEach(() => {
        localStorage.setItem("mx_user_id", "@me:telemat.app");
        document.body.innerHTML = `<div id="matrixchat"></div>`;
        undo = keepLastScreen();
    });
    afterEach(() => {
        undo();
        sessionStorage.clear();
        localStorage.clear();
        document.body.innerHTML = "";
    });

    it("keeps the chats as they are, without what doesn't work in a copy", () => {
        document.getElementById("matrixchat")!.innerHTML =
            `<div class="mx_MatrixChat_wrapper" id="a"><p id="list">Hi</p><img src="blob:x"><iframe></iframe></div>`;
        document.getElementById("list")!.scrollTop = 120;
        const { html, userId } = leave();
        expect(userId).toBe("@me:telemat.app");
        expect(html).toBe(`<div class="mx_MatrixChat_wrapper"><p data-scroll-top="120">Hi</p><img></div>`);
    });

    it("keeps nothing of a sign-in or once signed out", () => {
        document.getElementById("matrixchat")!.innerHTML = `<div class="mx_AuthPage"></div>`;
        expect(leave()).toBeNull();
        document.getElementById("matrixchat")!.innerHTML = `<div class="mx_MatrixChat_wrapper"></div>`;
        expect(leave()).not.toBeNull();
        localStorage.removeItem("mx_user_id");
        expect(leave()).toBeNull();
    });
});
