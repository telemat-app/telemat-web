/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { MatrixClientPeg } from "../MatrixClientPeg";
import PlatformPeg from "../PlatformPeg";
import { authedFetch } from "./authedFetch";

export type FeedbackKind = "bug" | "idea";

/**
 * Sends a bug report or an idea to the homeserver's feedback module (telemat-server), which keeps it and tells the
 * server's admins in their "Telemat reports" chat.
 */
export async function sendFeedback(kind: FeedbackKind, text: string): Promise<void> {
    const client = MatrixClientPeg.safeGet();
    const version = await PlatformPeg.get()
        ?.getAppVersion()
        .catch(() => "");
    const url = `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/feedback`;
    const response = await authedFetch(client, url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, text, app: "web", version: version ?? "" }),
    });
    if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `The server answered ${response.status}`);
    }
}
