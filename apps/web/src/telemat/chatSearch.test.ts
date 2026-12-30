/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { attachmentsOf, linksOf, matchesSearch, type SearchKind, snippet } from "./chatSearch";

const KINDS: SearchKind[] = ["text", "media", "video", "file", "link", "voice", "music"];
const kindsOf = (content: object): SearchKind[] => KINDS.filter((kind) => matchesSearch(content, { kind }));

describe("chatSearch", () => {
    it("sorts messages into categories", () => {
        expect(kindsOf({ msgtype: "m.text", body: "hello" })).toEqual(["text"]);
        expect(kindsOf({ msgtype: "m.image", body: "a.jpg" })).toEqual(["text", "media"]);
        expect(kindsOf({ msgtype: "m.video", body: "a.mp4" })).toEqual(["text", "media", "video"]);
        expect(kindsOf({ msgtype: "m.video", info: { "fi.mau.gif": true } })).toEqual(["text", "media"]);
        expect(kindsOf({ msgtype: "m.video", info: { "fi.mau.telegram.round_message": true } })).toEqual([
            "text",
            "voice",
        ]);
        expect(kindsOf({ "msgtype": "m.audio", "org.matrix.msc3245.voice": {} })).toEqual(["text", "voice"]);
        expect(kindsOf({ msgtype: "m.audio", body: "song.mp3" })).toEqual(["text", "music"]);
        expect(kindsOf({ msgtype: "m.file", body: "see https://example.com" })).toEqual(["text", "file", "link"]);
    });

    it("finds a gallery by what is in it, and takes it apart", () => {
        const content = {
            msgtype: "dm.filament.gallery",
            body: "",
            itemtypes: [
                { itemtype: "m.image", body: "1.jpg", url: "mxc://a/1" },
                { itemtype: "m.video", body: "2.mp4", url: "mxc://a/2" },
            ],
        };
        expect(kindsOf(content)).toEqual(["text", "media", "video"]);
        const event = new MatrixEvent({ type: "m.room.message", event_id: "$1", content });
        expect(attachmentsOf(event, "media").map((e) => e.getContent().url)).toEqual(["mxc://a/2", "mxc://a/1"]);
        expect(attachmentsOf(event, "video").map((e) => e.getContent().msgtype)).toEqual(["m.video"]);
        expect(attachmentsOf(event, "video")[0].getId()).toBe("$1");
    });

    it("finds words in any order and as parts of words", () => {
        const content = { msgtype: "m.text", body: "Завтра едем в Берлин" };
        expect(matchesSearch(content, { kind: "text", query: "берл завтра" })).toBe(true);
        expect(matchesSearch(content, { kind: "text", query: "берлин париж" })).toBe(false);
    });

    it("lists the links with their previews, without mentions", () => {
        const content = {
            "msgtype": "m.text",
            "body": "See https://example.com/a?b=1&c=2, www.test.org. And Bob",
            "formatted_body":
                'See <a href="https://example.com/a?b=1&amp;c=2">it</a> <a href="https://matrix.to/#/@bob:a.b">Bob</a>',
            "com.beeper.linkpreviews": [{ "matched_url": "https://example.com/a?b=1&c=2", "og:title": "A page" }],
        };
        expect(linksOf(content)).toEqual([
            { url: "https://example.com/a?b=1&c=2", title: "A page" },
            { url: "https://www.test.org" },
        ]);
    });

    it("shows the text around the first word found", () => {
        const pieces = snippet("word ".repeat(40) + "needle in a haystack", "NEEDLE");
        expect(pieces[0].text.startsWith("…word")).toBe(true);
        expect(pieces[1]).toEqual({ text: "needle", hit: true });
        expect(snippet("a (b) c", "(b)")).toEqual([
            { text: "a ", hit: false },
            { text: "(b)", hit: true },
            { text: " c", hit: false },
        ]);
    });
});
