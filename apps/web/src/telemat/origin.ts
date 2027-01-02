/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { shownUserId } from "matrix-js-sdk/src/models/room-member";
import { EventType, type Room } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import DMRoomMap from "../utils/DMRoomMap";
import { isDeletedChatNotice } from "./bridgeNotices";
import { SDKContextClass } from "../contexts/SDKContextClass.ts";

// A bridge's users: its bot, and the people of the messenger, e.g. @whatsapp_4915111111111:server.
const BRIDGE_USER = /^@(?:own[0-9a-f]{10}_)?(telegram|whatsapp|signal|instagram|messenger)(?:_.+|bot):/;

const NETWORK_NAMES: Record<string, string> = {
    telegram: "Telegram",
    whatsapp: "WhatsApp",
    signal: "Signal",
    instagram: "Instagram",
    messenger: "FB Messenger",
};

/** Where a chat or person comes from, like Telemat for Android shows it: the messenger, and the raw ID for a hint. */
export interface ChatOrigin {
    /** The messenger's logo, for a badge on the avatar; none for Matrix. */
    logo?: string;
    /** "WhatsApp", "Instagram (Seva)" where there are several accounts, or "Matrix". */
    label: string;
    /** The address on Matrix, of the person in a direct chat or of the chat; none for a bridged one, whose ID says nothing. */
    address?: string;
}

function bridgeState(room: Room): Record<string, any> | undefined {
    const event =
        room.currentState.getStateEvents("m.bridge")[0] ?? room.currentState.getStateEvents("uk.half-shot.bridge")[0];
    return event?.getContent();
}

/** The chat's ID on its messenger, from the bridge, or undefined for a Matrix chat. */
export function bridgedChatId(room: Room): string | undefined {
    const id = bridgeState(room)?.channel?.id;
    return typeof id === "string" ? id : undefined;
}

/** Whether a chat is on another messenger, through a bridge. */
export function isBridged(room: Room): boolean {
    return !!bridgeState(room);
}

/** Whether a chat was deleted on its messenger, and is kept only here: the notice is the last message it can get. */
export function isDeletedOnMessenger(room: Room): boolean {
    const messages = room
        .getLiveTimeline()
        .getEvents()
        .filter((event) => event.getType() === EventType.RoomMessage);
    return !!messages.length && isDeletedChatNotice(messages[messages.length - 1].getContent());
}

/** The logo of a bridged chat's messenger, from the bridge's m.bridge state, or null for a Matrix chat. */
export function networkLogo(room: Room): string | null {
    const avatarUrl = bridgeState(room)?.protocol?.avatar_url;
    return typeof avatarUrl === "string" ? mediaFromMxc(avatarUrl).getSquareThumbnailHttp(32) : null;
}

/** The messenger a bridged chat is on, or undefined for a Matrix chat. */
export function networkName(room: Room): string | undefined {
    const protocol = bridgeState(room)?.protocol;
    return protocol && (NETWORK_NAMES[protocol.id] ?? protocol.displayname ?? protocol.id);
}

const addressOf = (userId: string): string | undefined => (shownUserId(userId) === userId ? userId : undefined);

/** Where a chat comes from. */
export function chatOrigin(room: Room): ChatOrigin {
    const dmPartner = DMRoomMap.shared().getUserIdForRoomId(room.roomId);
    const address = (dmPartner && addressOf(dmPartner)) ?? room.getCanonicalAlias() ?? undefined;
    const protocol = bridgeState(room)?.protocol;
    if (!protocol) {
        const network = dmPartner ? BRIDGE_USER.exec(dmPartner)?.[1] : undefined;
        return { label: network ? NETWORK_NAMES[network] : "Matrix", address };
    }
    let label: string = networkName(room) ?? "";
    // With several accounts on the messenger, which one: its space is named e.g. "Instagram (Seva)".
    const spaceStore = SDKContextClass.instance.spaceStore;
    if (spaceStore.telematAccountNumber(room.roomId)) {
        const space = [...spaceStore.getKnownParents(room.roomId)]
            .map((id) => room.client.getRoom(id))
            .find((s) => s && spaceStore.telematGroupOf(s.roomId));
        if (space) label = space.name;
    }
    return { logo: networkLogo(room) ?? undefined, label, address };
}

/** The messenger of a person found by their Matrix ID, e.g. "WhatsApp" for @whatsapp_…, or "Matrix". */
export function userOrigin(userId: string): ChatOrigin {
    const network = BRIDGE_USER.exec(userId)?.[1];
    return { label: network ? NETWORK_NAMES[network] : "Matrix", address: addressOf(userId) };
}
