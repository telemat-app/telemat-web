/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { afterEach, describe, expect, it, vi } from "vitest";

import { canLogOutDevices, logOutDevices } from "./deviceLogout";

const client = {
    getHomeserverUrl: () => "https://hs.example/",
    getAccessToken: () => "token",
} as unknown as MatrixClient;
const answer = (status: number, body: object): void => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
};

describe("deviceLogout", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("is there only where the server has it", async () => {
        answer(200, {});
        expect(await canLogOutDevices(client)).toBe(true);
        answer(404, { errcode: "M_UNRECOGNIZED" });
        expect(await canLogOutDevices(client)).toBe(false);
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        expect(await canLogOutDevices(client)).toBe(false);
    });

    it("signs devices out, and says why it couldn't", async () => {
        answer(200, {});
        await logOutDevices(client, ["ABC", "DEF"]);
        expect(fetch).toHaveBeenCalledWith(
            "https://hs.example/_synapse/client/telemat/device_logout",
            expect.objectContaining({ method: "POST", body: JSON.stringify({ device_ids: ["ABC", "DEF"] }) }),
        );
        answer(502, { error: "Couldn't remove the device" });
        await expect(logOutDevices(client, ["ABC"])).rejects.toThrow("Couldn't remove the device");
    });
});
