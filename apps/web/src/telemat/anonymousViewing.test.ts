/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    endAnonymousViewing,
    isViewingAnonymously,
    onOpenRoomChanged,
    startAnonymousViewing,
    subscribeAnonymousViewing,
} from "./anonymousViewing";

describe("anonymousViewing", () => {
    beforeEach(() => endAnonymousViewing());

    it("is on for its chat only, and through opening it", () => {
        startAnonymousViewing("!a");
        onOpenRoomChanged("!a");
        expect(isViewingAnonymously("!a")).toBe(true);
        expect(isViewingAnonymously("!b")).toBe(false);
        expect(isViewingAnonymously(undefined)).toBe(false);
    });

    it("ends when another chat or none is opened", () => {
        startAnonymousViewing("!a");
        onOpenRoomChanged("!b");
        expect(isViewingAnonymously("!a")).toBe(false);
        startAnonymousViewing("!a");
        onOpenRoomChanged(null);
        expect(isViewingAnonymously("!a")).toBe(false);
    });

    it("tells its listeners, and survives a reload", async () => {
        const listener = vi.fn();
        const unsubscribe = subscribeAnonymousViewing(listener);
        startAnonymousViewing("!a");
        startAnonymousViewing("!a");
        expect(listener).toHaveBeenCalledTimes(1);
        unsubscribe();
        vi.resetModules();
        const reloaded = await import("./anonymousViewing");
        expect(reloaded.isViewingAnonymously("!a")).toBe(true);
    });
});
