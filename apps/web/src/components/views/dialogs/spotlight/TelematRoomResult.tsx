/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { ListViewIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { RoomNotificationStateStore } from "../../../../stores/notifications/RoomNotificationStateStore";
import { ChevronFace } from "../../../structures/ContextMenu";
import { RoomGeneralContextMenu } from "../../context_menus/RoomGeneralContextMenu";
import { IconizedContextMenuOption } from "../../context_menus/IconizedContextMenu";
import { type ButtonEvent } from "../../elements/AccessibleButton";
import { NetworkIcon } from "../../elements/TelematNetworkIcon";
import { NotificationBadge } from "../../rooms/NotificationBadge/NotificationBadge";
import { chatOrigin } from "../../../../telemat/origin";
import { personName } from "../../../../telemat/people";
import { showInList } from "../../../../telemat/showInList";
import { Option } from "./Option";
import { RoomResultContextMenus } from "./RoomResultContextMenus";
import { OriginAvatar, OriginDetails } from "./TelematOrigin";

interface Props {
    id: string;
    /** The newest chat, and all those with the same person. */
    room: Room;
    chats: Room[];
    label: string;
    avatarSize: string;
    onView: (room: Room, viaKeyboard: boolean) => void;
    onFinished: () => void;
}

/**
 * A chat among the search results, or a person with all their chats, each a button, like in the chat list. A right click
 * or a long press opens its menu, which also shows where it is in the list.
 */
export function TelematRoomResult({ id, room, chats, label, avatarSize, onView, onFinished }: Props): JSX.Element {
    const [menuAt, setMenuAt] = useState<{ left: number; top: number }>();
    const isPerson = chats.length > 1;
    const name = isPerson ? personName(chats) : room.name;
    const detailsId = `${id}_details`;
    return (
        <>
            <Option
                id={id}
                onClick={(ev) => onView(room, ev?.type !== "click")}
                onContextMenu={(ev: React.MouseEvent) => {
                    ev.preventDefault();
                    setMenuAt({ left: ev.clientX, top: ev.clientY });
                }}
                endAdornment={<RoomResultContextMenus room={room} />}
                aria-label={label}
                aria-describedby={detailsId}
            >
                <OriginAvatar room={room} size={avatarSize} />
                <span className="mx_SpotlightDialog_result_name" title={name}>
                    {name}
                </span>
                <NotificationBadge
                    notification={RoomNotificationStateStore.instance.getRoomState(room)}
                    className="mx_SpotlightDialog_notificationBadge"
                />
                {isPerson ? (
                    <span id={detailsId} className="mx_TelematResultChats">
                        {chats.map((chat) => (
                            <button
                                key={chat.roomId}
                                type="button"
                                tabIndex={-1}
                                title={`${chat.name} on ${chatOrigin(chat).label}`}
                                aria-label={`${chat.name} on ${chatOrigin(chat).label}`}
                                onClick={(ev) => {
                                    ev.stopPropagation();
                                    onView(chat, false);
                                }}
                            >
                                <NetworkIcon room={chat} />
                            </button>
                        ))}
                    </span>
                ) : (
                    <OriginDetails id={detailsId} origin={chatOrigin(room)} />
                )}
            </Option>
            {menuAt && (
                <RoomGeneralContextMenu
                    {...menuAt}
                    chevronFace={ChevronFace.None}
                    room={room}
                    onFinished={() => setMenuAt(undefined)}
                    telematFirst={
                        <IconizedContextMenuOption
                            icon={<ListViewIcon />}
                            label="Show in chat list"
                            onClick={(ev: ButtonEvent) => {
                                ev.stopPropagation();
                                setMenuAt(undefined);
                                onFinished();
                                showInList(room);
                            }}
                        />
                    }
                />
            )}
        </>
    );
}
