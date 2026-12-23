/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendLongPressOnIos } from "./phone";
import { onPhoneBack } from "./phoneBack";

vi.mock("../Modal", () => ({ default: {}, ModalManagerEvent: {} }));
vi.mock("../stores/right-panel/RightPanelStore", () => ({ default: {} }));

function touch(type: string, target: Element, clientX = 10): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches: type === "touchend" ? [] : [{ clientX, clientY: 20 }] });
    target.dispatchEvent(event);
    return event;
}

describe("sendLongPressOnIos", () => {
    let undo: () => void;
    let message: HTMLElement;
    const onMenu = vi.fn((ev: Event) => ev.preventDefault());

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal("navigator", {
            userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
            platform: "iPhone",
            maxTouchPoints: 5,
        });
        message = document.createElement("div");
        message.innerHTML = "<span>Hi</span><a href='#'>link</a>";
        message.addEventListener("contextmenu", onMenu);
        document.body.append(message);
        undo = sendLongPressOnIos();
    });

    afterEach(() => {
        undo();
        message.remove();
        onMenu.mockClear();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("opens the menu on a long press, which is then not a tap", () => {
        touch("touchstart", message.querySelector("span")!);
        vi.advanceTimersByTime(600);
        expect(onMenu).toHaveBeenCalledTimes(1);
        expect(touch("touchend", message).defaultPrevented).toBe(true);
    });

    it("leaves taps, scrolling and links alone", () => {
        touch("touchstart", message);
        vi.advanceTimersByTime(100);
        expect(touch("touchend", message).defaultPrevented).toBe(false);
        touch("touchstart", message);
        touch("touchmove", message, 60);
        vi.advanceTimersByTime(600);
        touch("touchend", message);
        touch("touchstart", message.querySelector("a")!);
        vi.advanceTimersByTime(600);
        expect(onMenu).not.toHaveBeenCalled();
    });
});

describe("onPhoneBack", () => {
    let current: FakeWatcher | undefined;
    class FakeWatcher extends EventTarget {
        public constructor() {
            super();
            // oxlint-disable-next-line typescript/no-this-alias
            current = this;
        }
        public destroy(): void {
            current = undefined;
        }
    }

    // A watcher is gone once it closed.
    const back = (): void => {
        const watcher = current!;
        current = undefined;
        watcher.dispatchEvent(new Event("close"));
    };

    beforeEach(() => {
        vi.stubGlobal("CloseWatcher", FakeWatcher);
        vi.stubGlobal("matchMedia", () => ({ matches: true }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("closes the topmost, then the one below, then leaves back to the browser", () => {
        const closed: string[] = [];
        const removeBelow = onPhoneBack(() => {
            closed.push("below");
            removeBelow();
        });
        const removeTop = onPhoneBack(() => {
            closed.push("top");
            removeTop();
        });
        back();
        back();
        expect(closed).toEqual(["top", "below"]);
        expect(current).toBeUndefined();
    });
});
