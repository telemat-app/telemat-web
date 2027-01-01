/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import classNames from "classnames";
import { Tooltip } from "@vector-im/compound-web";

import { Action } from "../../../../dispatcher/actions";
import dis from "../../../../dispatcher/dispatcher";
import { type ViewRoomPayload } from "../../../../dispatcher/payloads/ViewRoomPayload";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import {
    RoomNotificationStateStore,
    UPDATE_STATUS_INDICATOR,
} from "../../../../stores/notifications/RoomNotificationStateStore";
import { chatOrigin } from "../../../../telemat/origin";
import { people, PEOPLE_UPDATE_EVENT } from "../../../../telemat/people";
import { useIsPhone } from "../../../../telemat/phone";
import { showPersonChooser } from "../../../../telemat/personChooser";
import { NetworkIcon } from "../../elements/TelematNetworkIcon";

/**
 * The messengers of the open chat's person, to go from one to another; nothing when they have only this one. On a
 * phone just the open one's, which asks for another.
 */
export function PersonMessengers({ room }: { room: Room }): JSX.Element | null {
    // By room ID, so the icons stay where they are when messages come.
    const chats = useEventEmitterState(people, PEOPLE_UPDATE_EVENT, () =>
        [...people.chatsOf(room)].sort((a, b) => (a.roomId < b.roomId ? -1 : 1)),
    );
    const notifications = RoomNotificationStateStore.instance;
    const unread = useEventEmitterState(notifications, UPDATE_STATUS_INDICATOR, () =>
        chats
            .filter((chat) => chat !== room && hasUnread(chat))
            .map((chat) => chat.roomId)
            .join(),
    );
    const isPhone = useIsPhone();
    if (chats.length < 2 || !chats.includes(room)) return null;

    const open = (chat: Room): void => {
        if (chat === room) return;
        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: chat.roomId,
            metricsTrigger: undefined,
        });
    };
    if (isPhone) {
        return (
            <button
                type="button"
                className={classNames("mx_TelematMessengers_one", { mx_TelematMessengers_unread: unread })}
                aria-label={`${chatOrigin(room).label}, change messenger`}
                onClick={(e) => showPersonChooser(e.currentTarget, people.chatsOf(room))}
            >
                <NetworkIcon room={room} />
            </button>
        );
    }
    return (
        <div className="mx_TelematMessengers" role="group" aria-label="Messengers of this person">
            {chats.map((chat) => (
                <Tooltip key={chat.roomId} label={chatOrigin(chat).label}>
                    <button
                        type="button"
                        className={classNames({ mx_TelematMessengers_unread: unread.includes(chat.roomId) })}
                        aria-pressed={chat === room}
                        onClick={() => open(chat)}
                    >
                        <NetworkIcon room={chat} />
                    </button>
                </Tooltip>
            ))}
        </div>
    );
}

function hasUnread(room: Room): boolean {
    const state = RoomNotificationStateStore.instance.getRoomState(room);
    return !state.muted && state.hasAnyNotificationOrActivity;
}
