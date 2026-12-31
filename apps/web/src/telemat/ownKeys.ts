/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

interface OutgoingRequests {
    outgoingRequestsManager?: { doProcessOutgoingRequests(): Promise<void> };
}

/**
 * Sends this device's keys to the server, if they aren't there yet. The SDK only does so after the first full sync,
 * which with many chats takes long: until then the user's other devices don't know this one, and silently ignore its
 * request to be verified.
 */
export async function uploadOwnKeys(client: MatrixClient): Promise<void> {
    try {
        await (
            client.getCrypto() as OutgoingRequests | undefined
        )?.outgoingRequestsManager?.doProcessOutgoingRequests();
    } catch (e) {
        logger.warn("Telemat: couldn't send this device's keys yet", e);
    }
}
