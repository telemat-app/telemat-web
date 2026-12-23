/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { swipeBetweenTabs } from "./swipeTabs";

vi.mock("./phone", () => ({ isPhone: () => true }));

function swipe(target: Element, dx: number, dy = 0): void {
    const send = (type: string, x: number, y: number): void => {
        const event = new Event(type, { bubbles: true });
        Object.assign(event, { touches: type === "touchend" ? [] : [{ clientX: x, clientY: y }] });
        target.dispatchEvent(event);
    };
    send("touchstart", 200, 200);
    send("touchmove", 200 + dx / 2, 200 + dy / 2);
    send("touchmove", 200 + dx, 200 + dy);
    send("touchend", 0, 0);
}

describe("swipeBetweenTabs", () => {
    let undo: () => void;
    const clicked: string[] = [];

    beforeEach(() => {
        clicked.length = 0;
        const tab = (name: string, active = false, extra = "", inside = ""): string =>
            `<div class="mx_SpaceItem ${extra}"><div class="mx_SpaceButton ${active ? "mx_SpaceButton_active" : ""}">${name}</div>${inside}</div>`;
        document.body.innerHTML = `
            <div class="mx_SpacePanel">
                ${tab("All")}${tab("Matrix", true, "", tab("Inside"))}${tab("Bots")}${tab("Create", false, "mx_SpaceItem_new")}
            </div>
            <div class="mx_RoomListPanel"><div class="mx_TelematChatFilters"></div><p>Chat</p></div>`;
        document
            .querySelectorAll(".mx_SpaceButton")
            .forEach((button) => button.addEventListener("click", () => clicked.push(button.textContent!)));
        undo = swipeBetweenTabs();
    });
    afterEach(() => undo());

    it("goes to the next tab on a swipe left and to the previous one on a swipe right", () => {
        swipe(document.querySelector("p")!, -300);
        swipe(document.querySelector("p")!, 300);
        expect(clicked).toEqual(["Bots", "All"]);
        expect(document.querySelector<HTMLElement>(".mx_RoomListPanel")!.style.transform).toBe("");
    });

    it("leaves scrolling up and down, and the rows that scroll sideways, alone", () => {
        swipe(document.querySelector("p")!, -100, 300);
        swipe(document.querySelector(".mx_TelematChatFilters")!, -300);
        expect(clicked).toEqual([]);
    });

    it("stops at the last tab, before the button that makes a community", () => {
        document.querySelector(".mx_SpaceButton_active")!.classList.remove("mx_SpaceButton_active");
        document.querySelectorAll(".mx_SpaceButton")[3].classList.add("mx_SpaceButton_active");
        swipe(document.querySelector("p")!, -300);
        expect(clicked).toEqual([]);
    });
});
