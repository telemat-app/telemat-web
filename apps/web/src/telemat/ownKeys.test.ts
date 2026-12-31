/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";
// eslint-disable-next-line no-restricted-imports
import { RustCrypto } from "matrix-js-sdk/src/rust-crypto/rust-crypto";

import { uploadOwnKeys } from "./ownKeys";

const clientWith = (crypto: unknown): MatrixClient => ({ getCrypto: () => crypto }) as never;

describe("uploadOwnKeys", () => {
    it("has the SDK send what is waiting", async () => {
        const doProcessOutgoingRequests = vi.fn().mockResolvedValue(undefined);
        await uploadOwnKeys(clientWith({ outgoingRequestsManager: { doProcessOutgoingRequests } }));
        expect(doProcessOutgoingRequests).toHaveBeenCalledOnce();
    });

    it("doesn't fail without encryption or connection", async () => {
        await expect(uploadOwnKeys(clientWith(undefined))).resolves.toBeUndefined();
        const doProcessOutgoingRequests = vi.fn().mockRejectedValue(new Error("offline"));
        const client = clientWith({ outgoingRequestsManager: { doProcessOutgoingRequests } });
        await expect(uploadOwnKeys(client)).resolves.toBeUndefined();
    });

    it("relies on a field the SDK still has", () => {
        expect(RustCrypto.toString()).toContain("outgoingRequestsManager");
    });
});
