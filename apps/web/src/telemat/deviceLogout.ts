/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { authedFetch } from "./authedFetch";

const endpoint = (client: MatrixClient): string =>
    `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/device_logout`;

/**
 * Whether devices can be removed from inside the app where the sign-in is MAS, which itself only offers it on its
 * account page: the homeserver has the module (telemat-server, tab_login.py).
 */
export async function canLogOutDevices(client: MatrixClient): Promise<boolean> {
    try {
        return (await authedFetch(client, endpoint(client))).ok;
    } catch {
        return false;
    }
}

/** Signs out other devices of the account. */
export async function logOutDevices(client: MatrixClient, deviceIds: string[]): Promise<void> {
    const response = await authedFetch(client, endpoint(client), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device_ids: deviceIds }),
    });
    if (response.ok) return;
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `The server answered ${response.status}`);
}
