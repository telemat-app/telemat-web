/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { describe, expect, it } from "vitest";

import { isOwnSender } from "./ownAccounts";

const client = (content?: object): MatrixClient =>
    ({
        getUserId: () => "@me:example.org",
        getAccountData: () => content && { getContent: () => content },
    }) as unknown as MatrixClient;

describe("isOwnSender", () => {
    it("knows the user and their accounts on bridged networks", () => {
        const me = client({ user_ids: ["@telegram_1:example.org"] });
        expect(isOwnSender(me, "@me:example.org")).toBe(true);
        expect(isOwnSender(me, "@telegram_1:example.org")).toBe(true);
        expect(isOwnSender(me, "@telegram_2:example.org")).toBe(false);
        expect(isOwnSender(me, undefined)).toBe(false);
    });

    it("copes without the list, or with a broken one", () => {
        expect(isOwnSender(client(), "@telegram_1:example.org")).toBe(false);
        expect(isOwnSender(client({ user_ids: "x" }), "@telegram_1:example.org")).toBe(false);
    });
});
