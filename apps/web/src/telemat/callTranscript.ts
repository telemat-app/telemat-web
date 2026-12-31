/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type SummaryLine } from "./assistant";

/** The key of the message with a whole call's transcript: `{from, to, summary?}`. */
export const CALL_TRANSCRIPT_OF_KEY = "app.telemat.call.transcript_of";

/** What a transcript message has, taken apart: its title, the summary it came with, and who said what. */
export interface CallTranscript {
    title: string;
    summary?: string;
    text: string;
    lines: SummaryLine[];
}

export function parseCallTranscript(content: Record<string, any>): CallTranscript | undefined {
    const of = content[CALL_TRANSCRIPT_OF_KEY];
    const body = content.body;
    if (!of || typeof of !== "object" || typeof body !== "string") return undefined;
    // Each thing said starts with its time: "[21:00] Seva: shall we start?".
    const start = body.search(/^\[/m);
    if (start < 0) return undefined;
    const text = body.slice(start);
    const lines = text.split("\n").flatMap((line) => {
        const match = /^\[[^\]]*\] (.+?): (.*)$/.exec(line);
        return match ? [{ sender: match[1], text: match[2] }] : [];
    });
    return {
        title: body.split("\n", 1)[0].replace(/^📝\s*/u, ""),
        summary: typeof of.summary === "string" && of.summary ? of.summary : undefined,
        text,
        lines,
    };
}
