/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

// The topic of the personal space each mautrix bridge creates for each account, e.g. "Your Instagram bridged chats - Seva".
const BRIDGE_SPACE_TOPIC = /^Your (.+?) bridged chats(?: - (.+))?/;

/** The bridge, by the name the homeserver knows it by, of each messenger, by the name its spaces' topics give it. */
export const BRIDGE_BY_NETWORK: Record<string, string> = {
    "Telegram": "telegram",
    "WhatsApp": "whatsapp",
    "Instagram": "instagram",
    "Facebook Messenger": "messenger",
    "Signal": "signal",
};

/** The messenger of a bridge's personal space, or null for any other room. */
export function bridgeSpaceNetwork(room: Room): string | null {
    const topic = room.currentState.getStateEvents(EventType.RoomTopic, "")?.getContent()?.topic;
    return (typeof topic === "string" && BRIDGE_SPACE_TOPIC.exec(topic)?.[1]) || null;
}

/**
 * The accounts of each messenger with several, e.g. two Instagram profiles: their spaces, oldest first. The first one
 * leads the group: the space bar shows only it, for the messenger, with every account's chats in it.
 */
export function accountGroups(client: MatrixClient | null | undefined): Map<string, string[]> {
    const byNetwork = new Map<string, Room[]>();
    for (const room of client?.getVisibleRooms() ?? []) {
        if (!room.isSpaceRoom()) continue;
        const network = bridgeSpaceNetwork(room);
        if (!network) continue;
        if (!byNetwork.has(network)) byNetwork.set(network, []);
        byNetwork.get(network)!.push(room);
    }
    const groups = new Map<string, string[]>();
    for (const [network, spaces] of byNetwork) {
        if (spaces.length < 2) continue;
        const created = (r: Room): number => r.currentState.getStateEvents(EventType.RoomCreate, "")?.getTs() ?? 0;
        groups.set(
            network,
            spaces.sort((a, b) => created(a) - created(b)).map((r) => r.roomId),
        );
    }
    return groups;
}

/** The accounts' spaces of the messenger a space is one of, when it has several. */
export function groupOf(client: MatrixClient | null | undefined, spaceId: string): string[] | undefined {
    for (const spaces of accountGroups(client).values()) {
        if (spaces.includes(spaceId)) return spaces;
    }
    return undefined;
}
