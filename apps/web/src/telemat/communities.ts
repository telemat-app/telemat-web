/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import type SpaceStore from "../stores/spaces/SpaceStore";
import { type RoomsResult } from "../stores/room-list-v3/RoomListStoreV3";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { RoomNotificationStateStore } from "../stores/notifications/RoomNotificationStateStore";

/** A community among the chats of the open space: its chats, and how many of them are unread. */
export interface Community {
    chats: Room[];
    unreadChats: number;
    expanded: boolean;
}

/**
 * Communities among the chats, like Telemat for Android, WhatsApp and Telegram: a space inside the open one (e.g. a
 * WhatsApp community in WhatsApp's space) is one row, its own, where its newest chat would be, after the pinned chats.
 * Clicking it unfolds its chats under it; they leave the open space's own list. A community whose chats are all
 * archived goes to the archive with them.
 */
export class Communities {
    /** The communities in the list last worked out, by their space's room id. */
    public byId = new Map<string, Community>();
    /** The chats shown under an unfolded community. */
    public nested = new Set<string>();
    private expanded = new Set<string>();

    public constructor(private readonly spaceStore: SpaceStore) {}

    public toggle(spaceId: string): void {
        if (!this.expanded.delete(spaceId)) this.expanded.add(spaceId);
    }

    /**
     * The list with each community's chats folded into its row, or, with a community picked in the filters
     * ({@link onlyCommunityId}), only its chats.
     */
    public apply(result: RoomsResult, onlyCommunityId?: string): RoomsResult {
        this.byId = new Map();
        this.nested = new Set();
        // Meta spaces (Home, Matrix, Bots) aren't rooms and have no communities.
        const spaces = result.spaceId.startsWith("!") ? this.spaceStore.getChildSpaces(result.spaceId) : [];
        if (!spaces.length) return result;
        if (onlyCommunityId && spaces.some((space) => space.roomId === onlyCommunityId)) {
            const inIt = this.spaceStore.getSpaceFilteredRoomIds(onlyCommunityId);
            const sections = result.sections.map((section) => ({
                ...section,
                rooms: section.rooms.filter((room) => inIt.has(room.roomId)),
            }));
            return { ...result, sections };
        }

        const communityOf = new Map<string, Room>();
        for (const space of spaces) {
            for (const roomId of this.spaceStore.getSpaceFilteredRoomIds(space.roomId)) {
                if (!communityOf.has(roomId)) communityOf.set(roomId, space);
            }
        }
        const sections = result.sections.map((section) => {
            const chats = new Map<Room, Room[]>();
            for (const room of section.rooms) {
                const space = communityOf.get(room.roomId);
                if (!space) continue;
                if (!chats.has(space)) chats.set(space, []);
                chats.get(space)!.push(room);
            }
            if (!chats.size) return section;

            const rooms: Room[] = [];
            const placed = new Set<Room>();
            // A community whose newest chat is pinned still comes after the pinned chats.
            const waiting: Room[] = [];
            const place = (space: Room): void => {
                const inIt = chats.get(space)!;
                const community: Community = {
                    chats: inIt,
                    unreadChats: inIt.filter((room) => {
                        const state = RoomNotificationStateStore.instance.getRoomState(room);
                        return state.hasUnreadCount && !state.muted;
                    }).length,
                    expanded: this.expanded.has(space.roomId),
                };
                this.byId.set(space.roomId, community);
                placed.add(space);
                rooms.push(space);
                if (community.expanded) {
                    inIt.forEach((room) => this.nested.add(room.roomId));
                    rooms.push(...inIt);
                }
            };
            for (const room of section.rooms) {
                const space = communityOf.get(room.roomId);
                const pinned = Boolean(room.tags[DefaultTagID.Favourite]);
                if (!pinned) waiting.splice(0).forEach(place);
                if (!space) {
                    rooms.push(room);
                } else if (!placed.has(space) && !waiting.includes(space)) {
                    if (pinned) waiting.push(space);
                    else place(space);
                }
            }
            waiting.splice(0).forEach(place);
            return { ...section, rooms };
        });
        return { ...result, sections };
    }
}
