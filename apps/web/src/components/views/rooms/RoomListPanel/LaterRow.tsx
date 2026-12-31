/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import { TimeIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { useShowArchived } from "../../../../telemat/offered";
import { isDue, reminders, REMINDERS_UPDATE_EVENT } from "../../../../telemat/reminders";
import { formatSendAt, SCHEDULED_UPDATE_EVENT, scheduledMessages } from "../../../../telemat/scheduled";
import { showLater } from "../../dialogs/TelematLaterDialog";

/**
 * Telemat's row above the chats of what's for later, while there's something: reminders and scheduled messages, with
 * those that are due first. Those only to be answered are under "Unanswered" instead.
 */
export function LaterRow(): JSX.Element | null {
    const client = useMatrixClientContext();
    const showArchived = useShowArchived();
    const messages = useEventEmitterState(scheduledMessages, SCHEDULED_UPDATE_EVENT, () => scheduledMessages.messages);
    const timed = useEventEmitterState(reminders, REMINDERS_UPDATE_EVENT, () => reminders.all).filter(
        (reminder) => reminder.at !== undefined,
    );
    const due = timed.filter(isDue);

    // Those scheduled or changed on another device meanwhile show when coming back.
    useEffect(() => {
        const refresh = (): void => {
            if (document.visibilityState === "visible") void scheduledMessages.refresh(client);
        };
        refresh();
        document.addEventListener("visibilitychange", refresh);
        return () => document.removeEventListener("visibilitychange", refresh);
    }, [client]);

    if (showArchived || messages.length + timed.length === 0) return null;
    const chatName = (roomId: string): string => client.getRoom(roomId)?.name ?? "a chat you left";
    const [next] = [
        ...timed.map(({ at, roomId }) => ({ at: at!, roomId })),
        ...messages.map(({ sendAt, roomId }) => ({ at: sendAt, roomId })),
    ].sort((a, b) => a.at - b.at);
    const title = !timed.length ? "Scheduled messages" : !messages.length ? "Reminders" : "Reminders and scheduled";
    return (
        <button type="button" className="mx_TelematArchived" onClick={showLater}>
            <span className="mx_TelematArchived_icon" aria-hidden>
                <TimeIcon width="22px" height="22px" />
            </span>
            <span className="mx_TelematArchived_text">
                <span className="mx_TelematArchived_title">{title}</span>
                <span className="mx_TelematArchived_preview">
                    {due.length > 0
                        ? `Due: ${[...new Set(due.map(({ roomId }) => chatName(roomId)))].join(", ")}`
                        : `${formatSendAt(next.at)}: ${chatName(next.roomId)}`}
                </span>
            </span>
            <span className={`mx_TelematArchived_count ${due.length > 0 ? "mx_TelematArchived_count--due" : ""}`}>
                {due.length || messages.length + timed.length}
            </span>
        </button>
    );
}
