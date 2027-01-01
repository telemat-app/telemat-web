/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
// eslint-disable-next-line no-restricted-imports
import { RustCrypto } from "matrix-js-sdk/src/rust-crypto/rust-crypto";

import { ensureOwnKeys, uploadOwnKeys } from "./ownKeys";

const doProcessOutgoingRequests = vi.fn();
const crypto = {
    outgoingRequestsManager: { doProcessOutgoingRequests },
    olmMachine: { sign: async () => ({ asJSON: () => `{"@me:hs":{"ed25519:DEV":"signature"}}` }) },
    getOwnDeviceKeys: async () => ({ ed25519: "ed", curve25519: "curve" }),
};
const clientWith = (crypto: unknown, authedRequest?: unknown): MatrixClient =>
    ({
        getCrypto: () => crypto,
        getSafeUserId: () => "@me:hs",
        getDeviceId: () => "DEV",
        http: { authedRequest },
    }) as never;

describe("ownKeys", () => {
    beforeEach(() => void doProcessOutgoingRequests.mockReset());

    it("has the SDK send what is waiting", async () => {
        await uploadOwnKeys(clientWith(crypto));
        expect(doProcessOutgoingRequests).toHaveBeenCalledOnce();
    });

    it("doesn't fail without encryption or connection", async () => {
        await expect(uploadOwnKeys(clientWith(undefined))).resolves.toBeUndefined();
        doProcessOutgoingRequests.mockRejectedValue(new Error("offline"));
        await expect(uploadOwnKeys(clientWith(crypto))).resolves.toBeUndefined();
    });

    it("relies on fields the SDK still has", () => {
        expect(RustCrypto.toString()).toContain("outgoingRequestsManager");
        expect(RustCrypto.toString()).toContain("olmMachine");
    });

    it("sends the keys itself when the server doesn't have them", async () => {
        let onServer: Record<string, unknown> | undefined;
        const request = vi.fn(async (_method, path, _query, body) => {
            if (path === "/keys/upload") onServer = body.device_keys;
            return path === "/keys/query" ? { device_keys: { "@me:hs": onServer ? { DEV: onServer } : {} } } : {};
        });
        await ensureOwnKeys(clientWith(crypto, request));
        expect(onServer).toMatchObject({
            device_id: "DEV",
            keys: { "curve25519:DEV": "curve", "ed25519:DEV": "ed" },
            signatures: { "@me:hs": { "ed25519:DEV": "signature" } },
        });
        request.mockClear();
        await ensureOwnKeys(clientWith(crypto, request));
        expect(request).toHaveBeenCalledOnce();
    });

    it("tells why the keys can't be sent", async () => {
        const request = async (_method: unknown, path: string): Promise<object> => {
            if (path === "/keys/upload") throw new Error("blocked");
            return {};
        };
        await expect(ensureOwnKeys(clientWith(crypto, request))).rejects.toThrow("blocked");
    });
});
