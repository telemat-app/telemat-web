/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { CALL_TRANSCRIPT_OF_KEY, parseCallTranscript } from "./callTranscript";

const TITLE = "📝 Call transcript, 16/12/2026 21:00–21:40";
const TEXT = "[21:00] Anna: shall we start?\n[21:01 PM] Bob: yes: at six";

describe("parseCallTranscript", () => {
    it("takes a transcript apart", () => {
        const content = { body: `${TITLE}\n\n${TEXT}`, [CALL_TRANSCRIPT_OF_KEY]: { from: 1, to: 2 } };
        expect(parseCallTranscript(content)).toEqual({
            title: "Call transcript, 16/12/2026 21:00–21:40",
            summary: undefined,
            text: TEXT,
            lines: [
                { sender: "Anna", text: "shall we start?" },
                { sender: "Bob", text: "yes: at six" },
            ],
        });
    });

    it("finds the summary", () => {
        const summary = "• They start at six";
        const content = {
            body: `${TITLE}\n\n${summary}\n\n${TEXT}`,
            [CALL_TRANSCRIPT_OF_KEY]: { from: 1, to: 2, summary },
        };
        expect(parseCallTranscript(content)).toMatchObject({ summary, text: TEXT });
    });

    it("leaves other messages alone", () => {
        expect(parseCallTranscript({ body: TEXT })).toBeUndefined();
        expect(parseCallTranscript({ body: "nothing said", [CALL_TRANSCRIPT_OF_KEY]: {} })).toBeUndefined();
    });
});
