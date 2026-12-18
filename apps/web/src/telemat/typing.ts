/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room, type RoomMember, RoomMemberEvent } from "matrix-js-sdk/src/matrix";

import DMRoomMap from "../utils/DMRoomMap";

/**
 * Who is typing in each chat, for the chat list to say so like Telegram does, in place of the last message. The
 * bridges pass on typing from Telegram, WhatsApp and the others.
 */
const listeners = new Map<string, Set<() => void>>();
const watched = new WeakSet<MatrixClient>();

function onTyping(_event: unknown, member: RoomMember): void {
    listeners.get(member.roomId)?.forEach((listener) => listener());
}

/** Calls [listener] when someone starts or stops typing in the room; returns what stops it. */
export function watchTyping(client: MatrixClient, roomId: string, listener: () => void): () => void {
    if (!watched.has(client)) {
        watched.add(client);
        client.on(RoomMemberEvent.Typing, onTyping);
    }
    if (!listeners.has(roomId)) listeners.set(roomId, new Set());
    listeners.get(roomId)!.add(listener);
    return () => {
        listeners.get(roomId)?.delete(listener);
        if (listeners.get(roomId)?.size === 0) listeners.delete(roomId);
    };
}

/** "typing…" in a direct chat, "Anna is typing…" in a group, or nothing when nobody is. */
export function typingText(room: Room): string | undefined {
    const typing = room.getMembers().filter((m) => m.typing && m.userId !== room.myUserId);
    if (typing.length === 0) return undefined;
    if (DMRoomMap.shared().getUserIdForRoomId(room.roomId)) return "typing…";
    if (typing.length === 1) return `${typing[0].name} is typing…`;
    if (typing.length === 2) return `${typing[0].name} and ${typing[1].name} are typing…`;
    return `${typing.length} people are typing…`;
}
