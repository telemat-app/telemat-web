/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { parseSharedPost, sharedPost, sharedPostPreview } from "./sharedPost";

const REEL = "https://www.instagram.com/reel/C4qbNJfN68N/?id=332";
const STORY = "https://www.instagram.com/stories/anna/406419";
const POST = "https://www.instagram.com/p/C3I8j4KvF4i/";

describe("sharedPost", () => {
    it("knows a reel with nothing but its link", () => {
        const post = parseSharedPost(`[${REEL}](${REEL})`)!;
        expect(post).toEqual({ kind: "Reel", network: "Instagram", url: REEL });
        expect(sharedPostPreview(post)).toBe("🎬 Reel");
    });

    it("has a post's title and text", () => {
        const post = parseSharedPost(`**anna.berg**\n@seva_hul\n<${POST}>`)!;
        expect(post).toMatchObject({ kind: "Post", title: "anna.berg", text: "@seva_hul" });
        expect(sharedPostPreview(post)).toBe("📷 Post · anna.berg");
    });

    it("says what a story was for", () => {
        const post = parseSharedPost(`> Replied to @anna's story\n\n[${STORY}](${STORY})`)!;
        expect(post).toMatchObject({ kind: "Story", context: "Replied to @anna's story" });
        expect(sharedPostPreview(post)).toBe("📷 Replied to @anna's story");
    });

    it("knows an event on Facebook", () => {
        const url = "https://www.facebook.com/events/1901377254369224/?ti=ls";
        expect(parseSharedPost(`${url}\n\nA dance\n${url}`)).toEqual({
            kind: "Event",
            network: "Facebook",
            url,
            text: "A dance",
        });
    });

    it("leaves other captions alone", () => {
        expect(parseSharedPost(`Look at ${POST} please`)).toBeUndefined();
        expect(parseSharedPost("[https://example.org/reel/1](https://example.org/reel/1)")).toBeUndefined();
        expect(sharedPost({ msgtype: "m.text", body: `<${POST}>` })).toBeUndefined();
        expect(sharedPost({ msgtype: "m.image", body: "a.jpg", filename: "a.jpg" })).toBeUndefined();
    });
});
