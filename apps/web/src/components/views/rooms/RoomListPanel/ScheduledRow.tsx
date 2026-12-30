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
import { formatSendAt, SCHEDULED_UPDATE_EVENT, scheduledMessages } from "../../../../telemat/scheduled";
import { showScheduledMessages } from "../../dialogs/TelematScheduledMessagesDialog";

/** Telemat's "Scheduled messages" row, above the chats while there are any: how many, and the next one. */
export function ScheduledRow(): JSX.Element | null {
    const client = useMatrixClientContext();
    const showArchived = useShowArchived();
    const messages = useEventEmitterState(scheduledMessages, SCHEDULED_UPDATE_EVENT, () => scheduledMessages.messages);

    // Those scheduled or changed on another device meanwhile show when coming back.
    useEffect(() => {
        const refresh = (): void => {
            if (document.visibilityState === "visible") void scheduledMessages.refresh(client);
        };
        refresh();
        document.addEventListener("visibilitychange", refresh);
        return () => document.removeEventListener("visibilitychange", refresh);
    }, [client]);

    if (showArchived || messages.length === 0) return null;
    const [next] = messages;
    return (
        <button type="button" className="mx_TelematArchived" onClick={showScheduledMessages}>
            <span className="mx_TelematArchived_icon" aria-hidden>
                <TimeIcon width="22px" height="22px" />
            </span>
            <span className="mx_TelematArchived_text">
                <span className="mx_TelematArchived_title">Scheduled messages</span>
                <span className="mx_TelematArchived_preview">
                    {formatSendAt(next.sendAt)}: {client.getRoom(next.roomId)?.name ?? "a chat you left"}
                </span>
            </span>
            <span className="mx_TelematArchived_count">{messages.length}</span>
        </button>
    );
}
