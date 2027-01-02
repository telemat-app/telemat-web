/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { isMouseFromTouchElsewhere } from "./touch";

describe("isMouseFromTouchElsewhere", () => {
    afterEach(() => void vi.restoreAllMocks());

    const row = document.body.appendChild(document.createElement("div"));
    const message = document.body.appendChild(document.createElement("div"));
    const text = message.appendChild(document.createElement("span"));

    it("is so right after a tap on what opened the message, not on the message itself", () => {
        row.dispatchEvent(new Event("touchstart", { bubbles: true }));
        expect(isMouseFromTouchElsewhere(message)).toBe(true);
        text.dispatchEvent(new Event("touchstart", { bubbles: true }));
        expect(isMouseFromTouchElsewhere(message)).toBe(false);
    });

    it("isn't once there's a real mouse", () => {
        row.dispatchEvent(new Event("touchstart", { bubbles: true }));
        const now = performance.now();
        vi.spyOn(performance, "now").mockReturnValue(now + 2000);
        expect(isMouseFromTouchElsewhere(message)).toBe(false);
        // Nor is there one where there's only touch.
        vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
        expect(isMouseFromTouchElsewhere(message)).toBe(true);
    });
});
