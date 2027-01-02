/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import classNames from "classnames";

import { Action } from "../../../dispatcher/actions";
import dis from "../../../dispatcher/dispatcher";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { RoomNotificationStateStore } from "../../../stores/notifications/RoomNotificationStateStore";
import { MessagePreviewStore } from "../../../stores/message-preview";
import { DefaultTagID } from "../../../stores/room-list-v3/skip-list/tag";
import { formatCount } from "../../../utils/FormattingUtils";
import { lastActivityTime } from "../../../telemat/lastActivity";
import { accountLabel, accountProfiles } from "../../../telemat/accountProfiles";
import { chatOrigin, networkName } from "../../../telemat/origin";
import { PERSON_CHOOSER_UPDATE_EVENT, personChooser } from "../../../telemat/personChooser";
import ContextMenu, { aboveRightOf, MenuItem } from "../../structures/ContextMenu";
import { NetworkIcon } from "./TelematNetworkIcon";

/** Which of the chats with a person to open: each messenger, with its last message and what's unread. */
export function TelematPersonChooser(): JSX.Element | null {
    const question = useEventEmitterState(personChooser, PERSON_CHOOSER_UPDATE_EVENT, () => personChooser.question);
    if (!question) return null;
    const close = (): void => personChooser.ask(undefined);
    return (
        <ContextMenu
            {...aboveRightOf(question.anchor, undefined, 4)}
            onFinished={close}
            menuClassName="mx_TelematPersonChooser"
            aria-label="Which chat to open"
        >
            {question.chats.map((room) => (
                <ChatLine key={room.roomId} room={room} onOpen={close} />
            ))}
        </ContextMenu>
    );
}

function ChatLine({ room, onOpen }: { room: Room; onOpen: () => void }): JSX.Element {
    const [preview, setPreview] = useState<string>();
    const account = accountProfiles.ofChat(room.roomId);
    const label = account ? `${networkName(room)} · ${accountLabel(account)}` : chatOrigin(room).label;
    const state = RoomNotificationStateStore.instance.getRoomState(room);

    useEffect(() => {
        let isCurrent = true;
        void MessagePreviewStore.instance
            .getPreviewForRoom(room, DefaultTagID.DM)
            .then((preview) => isCurrent && setPreview(preview?.text));
        return () => {
            isCurrent = false;
        };
    }, [room]);

    const open = (): void => {
        onOpen();
        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: room.roomId,
            metricsTrigger: "RoomList",
        });
    };
    return (
        <MenuItem className="mx_TelematPersonChooser_chat" onClick={open}>
            <NetworkIcon room={room} />
            <span className="mx_TelematPersonChooser_label">{label}</span>
            <span className="mx_TelematPersonChooser_time">{lastActivityTime(room)}</span>
            <span className="mx_TelematPersonChooser_preview">{preview ?? "No messages yet"}</span>
            {state.hasAnyNotificationOrActivity && (
                <span
                    className={classNames("mx_TelematPersonChooser_unread", {
                        mx_TelematPersonChooser_unread_muted: state.muted,
                    })}
                    aria-label={state.count > 0 ? `${state.count} unread` : "Unread"}
                >
                    {state.count > 0 && formatCount(state.count)}
                </span>
            )}
        </MenuItem>
    );
}
