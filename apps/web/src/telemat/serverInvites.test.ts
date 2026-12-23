/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { afterEach, describe, expect, it, vi } from "vitest";

import { canInviteToServer, createServerInvite } from "./serverInvites";

const client = {
    getHomeserverUrl: () => "https://hs.example/",
    getAccessToken: () => "token",
} as unknown as MatrixClient;
const answer = (status: number, body: object): void => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
};

describe("serverInvites", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("offers invites only to those the server lets", async () => {
        answer(200, {});
        expect(await canInviteToServer(client)).toBe(true);
        answer(403, { errcode: "M_FORBIDDEN" });
        expect(await canInviteToServer(client)).toBe(false);
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        expect(await canInviteToServer(client)).toBe(false);
    });

    it("makes an invite, and says why it couldn't", async () => {
        const invite = { code: "abc", link: "https://auth.example/register?code=abc", uses: 5, expires_at: 1 };
        answer(200, invite);
        expect(await createServerInvite(client, 5)).toEqual(invite);
        expect(fetch).toHaveBeenCalledWith(
            "https://hs.example/_synapse/client/telemat/invites",
            expect.objectContaining({ method: "POST", body: JSON.stringify({ uses: 5 }) }),
        );
        answer(403, { error: "Only admins" });
        await expect(createServerInvite(client, 1)).rejects.toThrow("Only admins");
    });
});
