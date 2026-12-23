/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { authedFetch } from "./authedFetch";

/** An invite to make an account on the homeserver: its link opens the sign-up with the code filled in. */
export interface ServerInvite {
    code: string;
    link: string;
    uses: number;
    expires_at: number;
}

const endpoint = (client: MatrixClient): string =>
    `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/invites`;

/** Whether the user can invite people to the homeserver: its admins can, where it has the module (telemat-server). */
export async function canInviteToServer(client: MatrixClient): Promise<boolean> {
    try {
        return (await authedFetch(client, endpoint(client))).ok;
    } catch {
        return false;
    }
}

export async function createServerInvite(client: MatrixClient, uses: number): Promise<ServerInvite> {
    const response = await authedFetch(client, endpoint(client), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uses }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `The server answered ${response.status}`);
    return result;
}
