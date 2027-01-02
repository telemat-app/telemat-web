/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { drafts, DRAFTS_UPDATE_EVENT } from "./drafts";

const write = (roomId: string, ...texts: string[]): void =>
    localStorage.setItem(`mx_cider_state_${roomId}`, JSON.stringify({ parts: texts.map((text) => ({ text })) }));

describe("drafts", () => {
    const onUpdate = vi.fn();
    beforeEach(() => {
        onUpdate.mockClear();
        drafts.on(DRAFTS_UPDATE_EVENT, onUpdate);
        return () => void drafts.off(DRAFTS_UPDATE_EVENT, onUpdate);
    });

    it("are one line, from when they were written", () => {
        write("!a", "See you", "\n", " at 8 ");
        drafts.settle("!a", 1000);
        expect(drafts.textOf("!a")).toBe("See you at 8");
        expect(drafts.timeOf("!a")).toBe(1000);
        expect(onUpdate).toHaveBeenCalledExactlyOnceWith("!a");
    });

    it("keep their time when a chat is opened and left without a change", () => {
        write("!b", "Hello");
        drafts.settle("!b", 1000);
        drafts.settle("!b", 2000);
        expect(drafts.timeOf("!b")).toBe(1000);
        expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    it("are gone once sent", () => {
        write("!c", "Hello");
        drafts.settle("!c", 1000);
        localStorage.removeItem("mx_cider_state_!c");
        drafts.settle("!c", 2000);
        expect(drafts.textOf("!c")).toBeUndefined();
        expect(drafts.timeOf("!c")).toBe(0);
    });

    it("say nothing of a chat without one", () => {
        write("!d", "  ");
        drafts.settle("!d");
        expect(drafts.textOf("!d")).toBeUndefined();
        expect(onUpdate).not.toHaveBeenCalled();
    });
});
