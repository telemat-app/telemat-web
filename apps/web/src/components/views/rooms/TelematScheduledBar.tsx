/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { TimeIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import {
    formatSendAt,
    SCHEDULED_UPDATE_EVENT,
    scheduledMessages,
    scheduledMessageText,
} from "../../../telemat/scheduled";

/** The room's scheduled messages, above the composer: how many, and each one to send now or cancel. */
export function TelematScheduledBar({ roomId }: { roomId: string }): JSX.Element | null {
    const client = useMatrixClientContext();
    const [messages, setMessages] = useState(scheduledMessages.inRoom(roomId));
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const update = (): void => setMessages(scheduledMessages.inRoom(roomId));
        scheduledMessages.on(SCHEDULED_UPDATE_EVENT, update);
        update();
        void scheduledMessages.refresh(client);
        return () => {
            scheduledMessages.off(SCHEDULED_UPDATE_EVENT, update);
        };
    }, [client, roomId]);

    // Sent ones leave the list once their time has come.
    useEffect(() => {
        if (messages.length === 0) return;
        const wait = Math.max(1000, messages[0].sendAt - Date.now() + 2000);
        const timer = setTimeout(() => void scheduledMessages.refresh(client), Math.min(wait, 60 * 60 * 1000));
        return () => clearTimeout(timer);
    }, [client, messages]);

    if (messages.length === 0) return null;
    return (
        <div className="mx_TelematScheduled">
            <button className="mx_TelematScheduled_header" onClick={() => setOpen(!open)}>
                <TimeIcon width="16px" height="16px" />
                <span>
                    {messages.length === 1 ? "1 scheduled message" : `${messages.length} scheduled messages`}
                    {" · next "}
                    {formatSendAt(messages[0].sendAt)}
                </span>
                <span className="mx_TelematScheduled_toggle">{open ? "Hide" : "Show"}</span>
            </button>
            {open && (
                <ul className="mx_TelematScheduled_list">
                    {messages.map((message) => (
                        <li key={message.delayId}>
                            <div className="mx_TelematScheduled_text">
                                <span className="mx_TelematScheduled_time">{formatSendAt(message.sendAt)}</span>
                                <span className="mx_TelematScheduled_body">{scheduledMessageText(message)}</span>
                            </div>
                            <button onClick={() => void scheduledMessages.sendNow(client, message.delayId)}>
                                Send now
                            </button>
                            <button
                                className="mx_TelematScheduled_cancel"
                                onClick={() => void scheduledMessages.cancel(client, message.delayId)}
                            >
                                Cancel
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
