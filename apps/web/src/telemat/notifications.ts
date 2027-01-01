/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { type IActionsObject } from "matrix-js-sdk/src/pushprocessor";

import { getRoomNotifsState, RoomNotifState } from "../RoomNotifs";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { SDKContextClass } from "../contexts/SDKContextClass";
import { calm } from "./calm";
import { isQuietNow } from "./quietHours";

/**
 * Telemat's notification rules, like Telemat for Android, WhatsApp and Telegram: archived chats, those in their quiet
 * hours and those outside the user's focus stay quiet, groups may wait to notify together, and a reaction to the user's own message notifies, "Reacted 👍 to: <the message>".
 */

// The homeserver's push rule for reactions to the user's own messages. Its condition (MSC3664, the reacted-to event's
// sender) is one the client can't check itself, so the client checks it here.
const REACTION_RULE_ID = "org.interferolog.reaction_to_own";

// Calls and invites still ring in an archived chat, and in quiet hours.
const RINGS_WHEN_ARCHIVED = new Set<string>([
    EventType.CallInvite,
    EventType.RTCNotification,
    EventType.CallNotify,
    EventType.RoomMember,
]);

/** The push actions for an event with Telemat's rules applied to the homeserver's. */
export function telematPushActions(
    client: MatrixClient,
    room: Room,
    ev: MatrixEvent,
    actions: IActionsObject | null,
): IActionsObject | null {
    // The bridges archive a chat by tagging it low priority.
    if (!RINGS_WHEN_ARCHIVED.has(ev.getType())) {
        if (room.tags[DefaultTagID.LowPriority]) return null;
        if (isQuietNow(room, SDKContextClass.instance.spaceStore)) return null;
        if (!calm.isInFocus(room)) return null;
        // Groups and channels notify together later, except for what's for the user alone.
        if (calm.isInDigest(room) && !actions?.tweaks?.highlight) return null;
    }
    if (ev.getType() !== EventType.Reaction || actions?.notify) return actions;
    if (!reactedToOwnMessage(client, room, ev)) return actions;
    const rule = client.pushRules?.global?.override?.find((r) => r.rule_id === REACTION_RULE_ID);
    if (!rule?.enabled || getRoomNotifsState(client, room.roomId) === RoomNotifState.Mute) return actions;
    return { notify: true, tweaks: { sound: "default" } };
}

function reactedToOwnMessage(client: MatrixClient, room: Room, ev: MatrixEvent): MatrixEvent | undefined {
    const relatedId = ev.getRelation()?.event_id;
    const message = relatedId ? room.findEventById(relatedId) : undefined;
    return message?.getSender() === client.getUserId() ? message : undefined;
}

/** What a notification of a reaction to the user's message says, e.g. "Reacted 👍 to: See you there". */
export function reactionNotificationText(client: MatrixClient, room: Room, ev: MatrixEvent): string | null {
    if (ev.getType() !== EventType.Reaction) return null;
    const key = ev.getRelation()?.key ?? "";
    const body = reactedToOwnMessage(client, room, ev)?.getContent().body;
    return typeof body === "string" && body.trim()
        ? `Reacted ${key} to: ${body.slice(0, 100)}`
        : `Reacted ${key} to your message`;
}
