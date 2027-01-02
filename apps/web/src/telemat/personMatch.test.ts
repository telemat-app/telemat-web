/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { isNameFound, likeness } from "./personMatch";

describe("likeness", () => {
    it("is highest for the same name, in any order, spelling or alphabet", () => {
        expect(likeness("Anna Berg", "berg, ANNA")).toBe(3);
        expect(likeness("Софія", "Sofiya")).toBe(3);
        expect(likeness("Юлия Гордеева", "Yuliia Gordeeva")).toBe(3);
        expect(likeness("Anča Ovsíková", "Anca Ovsikova")).toBe(3);
        expect(likeness("Євген", "Yevhen")).toBe(3);
    });

    it("is lower when one lacks the surname, and lower yet when only one name is shared", () => {
        expect(likeness("Sofia", "Sofia Rossi")).toBe(2);
        expect(likeness("Anna Berg", "Anna Long")).toBe(1);
    });

    it("is none for other people, phone numbers and initials", () => {
        expect(likeness("Anna", "Hanna")).toBe(0);
        expect(likeness("+43 123 456", "+43 123 789")).toBe(0);
        expect(likeness("J. Smith", "J. Miller")).toBe(0);
        expect(likeness("", "Anna")).toBe(0);
    });
});

describe("isNameFound", () => {
    it("looks for a part of the name, in any alphabet", () => {
        expect(isNameFound("Софія К.", "sof")).toBe(true);
        expect(isNameFound("Anna Berg", "a be")).toBe(true);
        expect(isNameFound("+43 123 456", "+43 1")).toBe(true);
        expect(isNameFound("Anna", "🙂")).toBe(false);
    });
});
