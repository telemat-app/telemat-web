/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { TimeIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import Modal from "../../../Modal";
import TelematScheduleDialog from "../dialogs/TelematScheduleDialog";
import { ScheduledFiles } from "./TelematScheduledFiles";
import {
    canEditScheduled,
    formatSendAt,
    hasScheduledFiles,
    type ScheduledMessage,
    SCHEDULED_UPDATE_EVENT,
    scheduledMessages,
    scheduledMessageText,
    scheduledText,
} from "../../../telemat/scheduled";

/** The room's scheduled messages, above the composer: how many, and each one to change, send now or delete. */
export function TelematScheduledBar({ roomId }: { roomId: string }): JSX.Element | null {
    const client = useMatrixClientContext();
    const [messages, setMessages] = useState(scheduledMessages.inRoom(roomId));
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<ScheduledMessage | null>(null);

    useEffect(() => {
        const update = (): void => setMessages(scheduledMessages.inRoom(roomId));
        scheduledMessages.on(SCHEDULED_UPDATE_EVENT, update);
        update();
        void scheduledMessages.refresh(client);
        return () => {
            scheduledMessages.off(SCHEDULED_UPDATE_EVENT, update);
        };
    }, [client, roomId]);

    if (messages.length === 0) return null;
    return (
        <div className="mx_TelematScheduled">
            <button type="button" className="mx_TelematScheduled_header" onClick={() => setOpen(!open)}>
                <TimeIcon width="16px" height="16px" />
                <span>
                    {messages.length === 1
                        ? `Scheduled for ${formatSendAt(messages[0].sendAt)}`
                        : `${messages.length} scheduled messages · the next ${formatSendAt(messages[0].sendAt)}`}
                </span>
                <span className="mx_TelematScheduled_toggle">{open ? "Hide" : "Show"}</span>
            </button>
            {open && (
                <ul className="mx_TelematScheduled_list">
                    {messages.map((message) =>
                        editing?.delayId === message.delayId ? (
                            <ScheduledEditor key={message.delayId} message={message} onDone={() => setEditing(null)} />
                        ) : (
                            <li key={message.delayId}>
                                <div className="mx_TelematScheduled_text">
                                    {/* The line above has the time of the only one already. */}
                                    {messages.length > 1 && (
                                        <span className="mx_TelematScheduled_time">{formatSendAt(message.sendAt)}</span>
                                    )}
                                    <ScheduledFiles message={message} />
                                    <span className="mx_TelematScheduled_body">{scheduledMessageText(message)}</span>
                                </div>
                                <ScheduledActions message={message} onEdit={() => setEditing(message)} />
                            </li>
                        ),
                    )}
                </ul>
            )}
        </div>
    );
}

/** What can be done with a scheduled message; sending and deleting ask first, as neither can be undone. */
export function ScheduledActions({ message, onEdit }: { message: ScheduledMessage; onEdit: () => void }): JSX.Element {
    const client = useMatrixClientContext();
    const [confirming, setConfirming] = useState<"send" | "delete" | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const confirm = async (): Promise<void> => {
        setBusy(true);
        setError(null);
        try {
            if (confirming === "send") await scheduledMessages.sendNow(client, message);
            else await scheduledMessages.cancel(client, message);
        } catch {
            setError(confirming === "send" ? "Couldn't send the message" : "Couldn't delete the message");
        }
        setBusy(false);
        setConfirming(null);
    };

    return (
        <div className="mx_TelematScheduled_actions">
            {confirming ? (
                <>
                    <span>{confirming === "send" ? "Send it now?" : "Delete it?"}</span>
                    <button
                        type="button"
                        className={confirming === "delete" ? "mx_TelematScheduled_cancel" : undefined}
                        disabled={busy}
                        onClick={() => void confirm()}
                    >
                        {confirming === "send" ? "Send" : "Delete"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirming(null)}>
                        Keep
                    </button>
                </>
            ) : (
                <>
                    {canEditScheduled(message) && (
                        <button type="button" onClick={onEdit}>
                            Edit
                        </button>
                    )}
                    <button type="button" onClick={() => setConfirming("send")}>
                        Send now
                    </button>
                    <button
                        type="button"
                        className="mx_TelematScheduled_cancel"
                        onClick={() => setConfirming("delete")}
                    >
                        Delete
                    </button>
                </>
            )}
            {error && <span className="mx_TelematScheduled_error">{error}</span>}
        </div>
    );
}

interface EditorProps {
    message: ScheduledMessage;
    /** The chat it's for, where that isn't clear already. */
    title?: string;
    onDone: () => void;
}

/** A scheduled message's text and time, being changed. */
export function ScheduledEditor({ message, title, onDone }: EditorProps): JSX.Element {
    const client = useMatrixClientContext();
    const [body, setBody] = useState(scheduledText(message));
    const [sendAt, setSendAt] = useState(message.sendAt);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hasFiles = hasScheduledFiles(message);
    const canSave = !saving && (hasFiles || !!body.trim());

    const pickTime = async (): Promise<void> => {
        const [picked] = await Modal.createDialog(TelematScheduleDialog, { initial: sendAt }).finished;
        if (picked) setSendAt(picked);
    };
    const save = async (): Promise<void> => {
        setSaving(true);
        setError(null);
        try {
            await scheduledMessages.replace(client, message, body.trim(), sendAt);
            onDone();
        } catch {
            setError("Couldn't change the message");
            setSaving(false);
        }
    };

    return (
        <li className="mx_TelematScheduled_editor">
            {title && <strong>{title}</strong>}
            <ScheduledFiles message={message} />
            <textarea
                value={body}
                placeholder={hasFiles ? "Add a caption" : undefined}
                autoFocus
                rows={Math.min(6, body.split("\n").length + 1)}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (canSave) void save();
                    } else if (e.key === "Escape") {
                        onDone();
                    }
                }}
            />
            <div className="mx_TelematScheduled_editorActions">
                <button type="button" onClick={() => void pickTime()}>
                    <TimeIcon width="16px" height="16px" /> {formatSendAt(sendAt)}
                </button>
                {error && <span className="mx_TelematScheduled_cancel">{error}</span>}
                <span className="mx_TelematScheduled_spacer" />
                <button type="button" onClick={onDone}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="mx_TelematScheduled_save"
                    disabled={!canSave}
                    onClick={() => void save()}
                >
                    Save
                </button>
            </div>
        </li>
    );
}
