/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { Method } from "matrix-js-sdk/src/matrix";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCode, enterCode, formatCode, normalizeCode, unseal } from "./verifyCode";

const ME = "@me:hs";
const secrets = { cross_signing: { master_key: "secret" } };

describe("verifyCode", () => {
    let stored: any;
    const imported = vi.fn();
    const signed = vi.fn();
    const device = (): any => ({
        getSafeUserId: () => ME,
        getDeviceId: () => "NEW",
        http: {
            authedRequest: async (method: Method, path: string, _query: unknown, body: unknown) => {
                if (path === "/keys/query") return { device_keys: { [ME]: { NEW: {} } } };
                if (method === Method.Put) stored = body;
                return stored;
            },
        },
        getCrypto: () => ({
            exportSecretsBundle: async () => secrets,
            importSecretsBundle: imported,
            crossSignDevice: signed,
            checkKeyBackupAndEnable: vi.fn(),
        }),
    });

    beforeEach(() => {
        stored = {};
        vi.clearAllMocks();
        vi.useRealTimers();
    });

    it("verifies another device once", async () => {
        const { code } = await createCode(device());
        expect(JSON.stringify(stored)).not.toContain("secret");
        await enterCode(device(), ` ${formatCode(code).toLowerCase()} `);
        expect(imported).toHaveBeenCalledWith(secrets);
        expect(signed).toHaveBeenCalledWith("NEW");
        expect(stored).toEqual({});
        await expect(enterCode(device(), code)).rejects.toThrow("expired or was used");
    });

    it("doesn't take a wrong, a short or an old code", async () => {
        const { code } = await createCode(device());
        const wrong = (code[0] === "A" ? "B" : "A") + code.slice(1);
        await expect(enterCode(device(), wrong)).rejects.toThrow("isn't the code");
        await expect(enterCode(device(), "AB12")).rejects.toThrow("16 letters");
        vi.useFakeTimers({ now: Date.now() + 11 * 60 * 1000, toFake: ["Date"] });
        await expect(enterCode(device(), code)).rejects.toThrow("expired");
        expect(imported).not.toHaveBeenCalled();
    });

    it("reads letters that look like digits as these", () => {
        expect(normalizeCode("o1-iL 9z")).toBe("01119Z");
        expect(formatCode("ABCDEFGHJKMNPQRS")).toBe("ABCD-EFGH-JKMN-PQRS");
        expect(formatCode("ABCDE")).toBe("ABCD-E");
    });

    // The same is in the Android app's VerificationCodesTest: one reads what the other wrote.
    it("reads what Android wrote", async () => {
        const sealed = {
            salt: "AQEBAQEBAQEBAQEBAQEBAQ",
            iv: "AgICAgICAgICAgIC",
            ciphertext: "sLevAj7sEGtEklOLLSqix4v+y8n7FtvpTm8",
            expires_at: 0,
        };
        expect(await unseal(sealed, "0123456789ABCDEF", ME)).toBe('{"a":"ž"}');
    });
});
