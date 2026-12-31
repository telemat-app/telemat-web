/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import { type RoomsResult } from "../stores/room-list-v3/RoomListStoreV3";
import type SpaceStore from "../stores/spaces/SpaceStore";
import { people } from "./people";

/**
 * The people among the chats of the open space: someone with several chats in it is one row, where their newest chat
 * would be. In one messenger's space that's mostly each chat by itself.
 */
export class PeopleRows {
    /** The chats of each row that stands for several, by the room id of the row, the newest first. */
    public byId = new Map<string, Room[]>();
    private rowOfChat = new Map<string, string>();

    public constructor(private readonly spaceStore: SpaceStore) {}

    /** The room id of the row a chat is in: its own, or its person's. */
    public rowOf(roomId: string): string;
    public rowOf(roomId: string | null | undefined): string | null | undefined;
    public rowOf(roomId: string | null | undefined): string | null | undefined {
        return (roomId && this.rowOfChat.get(roomId)) ?? roomId;
    }

    /** The list with the chats of each person in one row. */
    public apply(result: RoomsResult): RoomsResult {
        this.byId = new Map();
        this.rowOfChat = new Map();
        const inSpace = this.spaceStore.getSpaceFilteredRoomIds(result.spaceId);
        const sections = result.sections.map((section) => {
            const rooms = section.rooms.filter((room) => {
                if (this.rowOfChat.has(room.roomId)) return false;
                // Also those a filter leaves out, so that tapping the person always offers the same.
                const chats = people.chatsBeside(room).filter((chat) => inSpace.has(chat.roomId));
                if (chats.length > 1) {
                    this.byId.set(room.roomId, chats);
                    chats.forEach((chat) => this.rowOfChat.set(chat.roomId, room.roomId));
                }
                return true;
            });
            return rooms.length === section.rooms.length ? section : { ...section, rooms };
        });
        return { ...result, sections };
    }
}
