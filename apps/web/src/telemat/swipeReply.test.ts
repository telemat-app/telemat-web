/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { swipeToReply } from "./swipeReply";
import dis from "../dispatcher/dispatcher";
import { TimelineRenderingType } from "../contexts/RoomContext";

let maySend = true;
const event = {};

vi.mock("./phone", () => ({ isPhone: () => true }));
vi.mock("../dispatcher/dispatcher", () => ({ default: { dispatch: vi.fn(), register: vi.fn() } }));
vi.mock("../utils/EventUtils", () => ({ isContentActionable: () => true }));
vi.mock("../contexts/SDKContextClass", () => ({
    SDKContextClass: { instance: { roomViewStore: { getRoomId: () => "!room" } } },
}));
vi.mock("../MatrixClientPeg", () => ({
    MatrixClientPeg: {
        get: () => ({
            getRoom: () => ({
                maySendMessage: () => maySend,
                findEventById: (id: string) => (id === "$1" ? event : undefined),
            }),
        }),
    },
}));

function swipe(target: Element, dx: number, dy = 0): void {
    const send = (type: string, x: number, y: number): void => {
        const ev = new Event(type, { bubbles: true });
        Object.assign(ev, { touches: type === "touchend" ? [] : [{ clientX: x, clientY: y }] });
        target.dispatchEvent(ev);
    };
    send("touchstart", 200, 200);
    send("touchmove", 200 + dx / 2, 200 + dy / 2);
    send("touchmove", 200 + dx, 200 + dy);
    send("touchend", 0, 0);
}

describe("swipeToReply", () => {
    let undo: () => void;
    const tile = (): HTMLElement => document.querySelector(".mx_EventTile")!;

    beforeEach(() => {
        maySend = true;
        vi.mocked(dis.dispatch).mockClear();
        document.body.innerHTML = `<div class="mx_RoomView"><div class="mx_EventTile" data-event-id="$1"><p>Hello</p><pre>code</pre></div></div>`;
        undo = swipeToReply();
    });
    afterEach(() => undo());

    it("replies to the message swiped to the left", () => {
        swipe(document.querySelector("p")!, -90);
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "reply_to_event",
            event,
            context: TimelineRenderingType.Room,
        });
        expect(tile().style.transform).toBe("");
        expect(document.querySelector(".mx_TelematSwipeReply")).toBeNull();
    });

    it("doesn't reply after a short swipe, a scroll, a swipe to the right or on code that moves itself", () => {
        swipe(document.querySelector("p")!, -40);
        swipe(document.querySelector("p")!, -90, 200);
        swipe(document.querySelector("p")!, 90);
        swipe(document.querySelector("pre")!, -90);
        expect(dis.dispatch).not.toHaveBeenCalled();
    });

    it("leaves the messages of a chat that can't be written in", () => {
        maySend = false;
        swipe(document.querySelector("p")!, -90);
        expect(dis.dispatch).not.toHaveBeenCalled();
    });
});
