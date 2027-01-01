/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, Method } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

interface RustInternals {
    outgoingRequestsManager?: { doProcessOutgoingRequests(): Promise<void> };
    olmMachine?: { sign(message: string): Promise<{ asJSON(): string }> };
}

/**
 * Sends this device's keys to the server, if they aren't there yet. The SDK only does so after the first full sync,
 * which with many chats takes long: until then the user's other devices don't know this one, and silently ignore its
 * request to be verified.
 */
export async function uploadOwnKeys(client: MatrixClient): Promise<void> {
    try {
        await (client.getCrypto() as RustInternals | undefined)?.outgoingRequestsManager?.doProcessOutgoingRequests();
    } catch (e) {
        logger.warn("Telemat: couldn't send this device's keys yet", e);
    }
}

/** Whether the server has this device's keys, as the user's other devices get them. */
async function hasOwnKeys(client: MatrixClient): Promise<boolean> {
    const [userId, deviceId] = [client.getSafeUserId(), client.getDeviceId()!];
    const response = await client.http.authedRequest<{ device_keys?: Record<string, Record<string, object>> }>(
        Method.Post,
        "/keys/query",
        undefined,
        { device_keys: { [userId]: [deviceId] } },
    );
    return !!response.device_keys?.[userId]?.[deviceId];
}

/**
 * Makes sure that the server has this device's keys, or throws why it doesn't. The SDK hides when it couldn't send
 * them, and doesn't send them again once it believes that it did.
 */
export async function ensureOwnKeys(client: MatrixClient): Promise<void> {
    const crypto = client.getCrypto();
    if (!crypto) throw new Error("Encryption isn't ready yet");
    await uploadOwnKeys(client);
    if (await hasOwnKeys(client)) return;

    logger.warn("Telemat: the server doesn't have this device's keys, sending them again");
    const [userId, deviceId] = [client.getSafeUserId(), client.getDeviceId()!];
    const { ed25519, curve25519 } = await crypto.getOwnDeviceKeys();
    // In the order of canonical JSON, which is what's signed.
    const deviceKeys = {
        algorithms: ["m.olm.v1.curve25519-aes-sha2", "m.megolm.v1.aes-sha2"],
        device_id: deviceId,
        keys: { [`curve25519:${deviceId}`]: curve25519, [`ed25519:${deviceId}`]: ed25519 },
        user_id: userId,
    };
    const signatures = await (crypto as RustInternals).olmMachine!.sign(JSON.stringify(deviceKeys));
    await client.http.authedRequest(Method.Post, "/keys/upload", undefined, {
        device_keys: { ...deviceKeys, signatures: JSON.parse(signatures.asJSON()) },
    });
    if (!(await hasOwnKeys(client))) throw new Error("The server didn't take this device's keys");
}
