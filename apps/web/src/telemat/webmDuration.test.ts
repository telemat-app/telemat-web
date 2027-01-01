/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { patchHead } from "./webmDuration";

const hex = (text: string): Uint8Array => Uint8Array.from(text.split(" "), (b) => parseInt(b, 16));
// Chrome's: the segment, an Info of 25 bytes, then the tracks.
const INFO = "2a d7 b1 83 0f 42 40 4d 80 86 43 68 72 6f 6d 65 57 41 86 43 68 72 6f 6d 65";

describe("patchHead", () => {
    it("puts the length at the end of Info", () => {
        const head = hex(`18 53 80 67 01 ff ff ff ff ff ff ff 15 49 a9 66 99 ${INFO} 16 54 ae 6b`);
        expect(patchHead(head, 1500)).toEqual(
            hex(
                `18 53 80 67 01 ff ff ff ff ff ff ff 15 49 a9 66 a4 ${INFO} 44 89 88 40 97 70 00 00 00 00 00 16 54 ae 6b`,
            ),
        );
    });

    it("keeps a longer size's length", () => {
        const head = hex(`15 49 a9 66 01 00 00 00 00 00 00 19 ${INFO}`);
        expect(patchHead(head, 1500)?.slice(4, 12)).toEqual(hex("01 00 00 00 00 00 00 24"));
        expect(patchHead(hex(`15 49 a9 66 40 19 ${INFO}`), 1500)?.slice(4, 6)).toEqual(hex("40 24"));
    });

    it("leaves other files alone", () => {
        expect(patchHead(hex("00 01 02 03"), 1500)).toBeUndefined();
        expect(patchHead(hex(`15 49 a9 66 8b 44 89 88 40 97 70 00 00 00 00 00`), 1500)).toBeUndefined();
    });
});
