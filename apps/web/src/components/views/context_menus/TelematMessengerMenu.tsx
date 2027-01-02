/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ComponentProps, type JSX, useContext } from "react";
import { LinkIcon, MarkAsReadIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { SDKContext } from "../../../contexts/SDKContext.ts";
import { Action } from "../../../dispatcher/actions";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { RoomNotificationStateStore } from "../../../stores/notifications/RoomNotificationStateStore";
import { clearRoomNotification } from "../../../utils/notifications";
import { bridgeSpaceNetwork } from "../../../telemat/inboxes";
import { UserTab } from "../dialogs/UserTab";
import IconizedContextMenu, { IconizedContextMenuOption, IconizedContextMenuOptionList } from "./IconizedContextMenu";
import type SpaceContextMenu from "./SpaceContextMenu";

/** The menu of a messenger's tab: it's a space underneath, but none that one invites people to, leaves or has settings. */
export function TelematMessengerMenu({
    space,
    hideHeader,
    onFinished,
    ...props
}: ComponentProps<typeof SpaceContextMenu>): JSX.Element | null {
    const { client, spaceStore } = useContext(SDKContext);
    if (!space || !client) return null;
    const network = bridgeSpaceNetwork(space);
    const unread = [...spaceStore.getSpaceFilteredRoomIds(space.roomId)]
        .map((roomId) => client.getRoom(roomId))
        .filter((room) => {
            const state = room && RoomNotificationStateStore.instance.getRoomState(room);
            return !!state && (state.hasUnreadCount || state.isUnread);
        });
    return (
        <IconizedContextMenu {...props} onFinished={onFinished} className="mx_SpacePanel_contextMenu" compact>
            {!hideHeader && <div className="mx_SpacePanel_contextMenu_header">{network}</div>}
            <IconizedContextMenuOptionList first>
                <IconizedContextMenuOption
                    icon={<MarkAsReadIcon />}
                    label="Mark all as read"
                    disabled={unread.length === 0}
                    onClick={(ev) => {
                        ev.stopPropagation();
                        for (const room of unread) void clearRoomNotification(room!, client);
                        onFinished();
                    }}
                />
                <IconizedContextMenuOption
                    icon={<LinkIcon />}
                    label="Accounts and connection"
                    onClick={(ev) => {
                        ev.stopPropagation();
                        defaultDispatcher.dispatch({
                            action: Action.ViewUserSettings,
                            initialTabId: UserTab.Accounts,
                        });
                        onFinished();
                    }}
                />
            </IconizedContextMenuOptionList>
        </IconizedContextMenu>
    );
}
