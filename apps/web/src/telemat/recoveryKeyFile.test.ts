/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { encodeRecoveryKey } from "matrix-js-sdk/src/crypto-api";

import { findRecoveryKey, recoveryKeyFileText } from "./recoveryKeyFile";

describe("recoveryKeyFile", () => {
    const keys = [0, 7, 255].map((n) => encodeRecoveryKey(new Uint8Array(32).fill(n))!);

    it.each(keys)("finds the key %s in the file it wrote", (key) => {
        expect(findRecoveryKey(recoveryKeyFileText("@me:example.org", key))).toBe(key);
    });

    it("finds a key in a note, also without the spaces", () => {
        expect(findRecoveryKey(`my key\r\n${keys[1].replace(/ /g, "")}\r\n`)).toBe(keys[1].replace(/ /g, ""));
    });

    it("finds nothing in other files", () => {
        expect(findRecoveryKey("Dear diary, Everything is fine today and tomorrow")).toBeUndefined();
    });
});
