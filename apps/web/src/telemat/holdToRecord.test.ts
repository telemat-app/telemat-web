/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import { describe, expect, it } from "vitest";

import { holdOutcome, tooShort } from "./holdToRecord";

describe("holdToRecord", () => {
    it("cancels to the left and locks upwards", () => {
        expect(holdOutcome(-50, -50)).toBeUndefined();
        expect(holdOutcome(-121, -10)).toBe("cancel");
        expect(holdOutcome(-10, -101)).toBe("lock");
    });

    it("drops what was let go within a second", () => {
        expect(tooShort(undefined, 5000)).toBe(true);
        expect(tooShort(5000, 5900)).toBe(true);
        expect(tooShort(5000, 6100)).toBe(false);
    });
});
