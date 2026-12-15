/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

/**
 * A request to the homeserver's own extra APIs (the bridges' logins, transcripts...), with the user's token. Where the
 * sign-in is MAS the token lasts minutes: when it has run out, a request of the client's renews it, and this one is
 * sent again.
 */
export async function authedFetch(client: MatrixClient, url: string | URL, init: RequestInit = {}): Promise<Response> {
    const send = (): Promise<Response> =>
        fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${client.getAccessToken()}` } });
    const response = await send();
    if (response.status !== 401) return response;
    const token = client.getAccessToken();
    // The client renews its token on a 401 of its own.
    await client.whoami().catch(() => {});
    return client.getAccessToken() !== token ? send() : response;
}
