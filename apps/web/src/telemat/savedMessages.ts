/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { KnownMembership, type MatrixClient, Preset, type Room, Visibility } from "matrix-js-sdk/src/matrix";

import { Action } from "../dispatcher/actions";
import { type ViewRoomPayload } from "../dispatcher/payloads/ViewRoomPayload";
import dis from "../dispatcher/dispatcher";
import { allChatsLoaded } from "./quickStart";

/**
 * "Saved messages", like Telegram's: a chat with only the user, for notes and things to keep. Which chat it is lives
 * in the account data, so Telemat for Android and the web open the same one.
 */
export const SAVED_MESSAGES_TYPE = "org.interferolog.saved_messages";
export const SAVED_MESSAGES_NAME = "Saved messages";

/** The user's saved messages chat, if they have one. */
export function savedMessagesRoom(client: MatrixClient): Room | null {
    const roomId = client.getAccountData(SAVED_MESSAGES_TYPE as never)?.getContent()?.room_id;
    const room = typeof roomId === "string" ? client.getRoom(roomId) : null;
    return room?.getMyMembership() === KnownMembership.Join ? room : null;
}

/** Opens the saved messages chat, making it the first time. */
export async function openSavedMessages(client: MatrixClient): Promise<string> {
    let roomId = savedMessagesRoom(client)?.roomId;
    if (!roomId) {
        await allChatsLoaded();
        roomId = savedMessagesRoom(client)?.roomId;
    }
    if (!roomId) {
        roomId = (
            await client.createRoom({
                name: SAVED_MESSAGES_NAME,
                topic: "Notes and things to keep, for you only",
                preset: Preset.PrivateChat,
                visibility: Visibility.Private,
                initial_state: [
                    { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
                ],
            })
        ).room_id;
        await client.setAccountData(SAVED_MESSAGES_TYPE as never, { room_id: roomId } as never);
    }
    dis.dispatch<ViewRoomPayload>({ action: Action.ViewRoom, room_id: roomId, metricsTrigger: undefined });
    return roomId;
}
