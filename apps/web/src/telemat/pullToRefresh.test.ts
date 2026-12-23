/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pullToRefresh } from "./pullToRefresh";

vi.mock("./phone", () => ({ isPhone: () => true }));
vi.mock("../ContentMessages", () => ({ default: {} }));
vi.mock("../MatrixClientPeg", () => ({ MatrixClientPeg: {} }));
vi.mock("../PlatformPeg", () => ({ default: {} }));
vi.mock("../contexts/SDKContextClass.ts", () => ({ SDKContextClass: {} }));
vi.mock("../stores/CallStore", () => ({ CallStore: {} }));

function pull(target: Element, dy: number, dx = 0): void {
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

describe("pullToRefresh", () => {
    let undo: () => void;
    let finish: () => void;
    const onRefresh = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));

    beforeEach(() => {
        onRefresh.mockClear();
        document.body.innerHTML = `<div class="mx_RoomListPanel"><div id="scroller"><p>Chat</p></div></div><i>Else</i>`;
        undo = pullToRefresh(onRefresh);
    });
    afterEach(() => undo());

    it("refreshes on a long pull down, showing it until it's done", async () => {
        pull(document.querySelector("p")!, 250);
        expect(onRefresh).toHaveBeenCalledTimes(1);
        expect(document.querySelector(".mx_TelematPull_refreshing")).not.toBeNull();
        pull(document.querySelector("p")!, 250);
        expect(onRefresh).toHaveBeenCalledTimes(1);
        finish();
        await vi.waitFor(() => expect(document.querySelector(".mx_TelematPull")).toBeNull());
    });

    it("does nothing on a short pull, a swipe up or sideways, or elsewhere", () => {
        pull(document.querySelector("p")!, 60);
        pull(document.querySelector("p")!, -250);
        pull(document.querySelector("p")!, 100, 300);
        pull(document.querySelector("i")!, 250);
        expect(onRefresh).not.toHaveBeenCalled();
        expect(document.querySelector(".mx_TelematPull")).toBeNull();
    });

    it("lets a list that's scrolled down scroll back up", () => {
        document.querySelector("#scroller")!.scrollTop = 50;
        pull(document.querySelector("p")!, 250);
        expect(onRefresh).not.toHaveBeenCalled();
    });
});
