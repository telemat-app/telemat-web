/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { MessagePreviewStore } from "../stores/message-preview";

/** A message by its ID, wherever in the chat it is, and what it says in one line. */
export async function messageText(
    client: MatrixClient,
    roomId: string,
    eventId: string,
): Promise<{ event?: MatrixEvent; text: string }> {
    let event = client.getRoom(roomId)?.findEventById(eventId);
    try {
        if (!event) {
            event = client.getEventMapper()(await client.fetchRoomEvent(roomId, eventId));
            await client.decryptEventIfNeeded(event);
        }
    } catch (e) {
        logger.warn("Telemat: couldn't load a message", e);
        return { text: "The message couldn't be loaded" };
    }
    if (event.isRedacted()) return { event, text: "Deleted message" };
    if (event.isDecryptionFailure()) return { event, text: "The message can't be decrypted on this device" };
    return { event, text: MessagePreviewStore.instance.generatePreviewForEvent(event) || "A message" };
}
