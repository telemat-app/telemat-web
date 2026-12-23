/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";

/** Set by the homeserver's admin: `{"user_ids": ["@telegram_123:example.org", ...]}`. */
const ACCOUNT_DATA_TYPE = "org.interferolog.own_bridged_accounts";

/**
 * Whether a message's sender is the user, or their own account on a bridged network as the bridge shows it on Matrix:
 * without double puppeting, or in history bridged before it was set up, the user's messages come from that account.
 */
export function isOwnSender(client: MatrixClient, sender: string | undefined): boolean {
    if (!sender) return false;
    if (sender === client.getUserId()) return true;
    const userIds = client.getAccountData?.(ACCOUNT_DATA_TYPE as any)?.getContent<{ user_ids?: unknown }>().user_ids;
    return Array.isArray(userIds) && userIds.includes(sender);
}
