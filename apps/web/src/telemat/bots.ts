/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { KnownMembership } from "matrix-js-sdk/src/types";
import { type Room } from "matrix-js-sdk/src/matrix";

// The bridges' bots, e.g. @whatsappbot:server.
const BRIDGE_BOT = /^@(?:own[0-9a-f]{10}_)?(telegram|whatsapp|signal|instagram|messenger)bot:/;

/**
 * A chat with a bridge's bot, where the bridges are logged in and set up: only the user and the bot are in it. The
 * bridged chats have the bot in them too, but also the people of the chat.
 */
export function isBridgeBotRoom(room: Room): boolean {
    const others = room
        .getMembers()
        .filter((m) => m.membership === KnownMembership.Join || m.membership === KnownMembership.Invite)
        .filter((m) => m.userId !== room.myUserId);
    return others.length === 1 && BRIDGE_BOT.test(others[0].userId);
}
