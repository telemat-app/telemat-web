/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import Modal from "../../../Modal";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { Action } from "../../../dispatcher/actions";
import dis from "../../../dispatcher/dispatcher";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { messageText } from "../../../telemat/messageText";
import { isDue, type Reminder, reminders, REMINDERS_UPDATE_EVENT } from "../../../telemat/reminders";
import {
    canEditScheduled,
    formatSendAt,
    formatSendTime,
    SCHEDULED_UPDATE_EVENT,
    scheduledByDay,
    type ScheduledMessage,
    scheduledMessages,
    scheduledMessageText,
} from "../../../telemat/scheduled";
import { snackbar } from "../../../telemat/snackbar";
import RoomAvatar from "../avatars/RoomAvatar";
import { ScheduledEditor } from "../rooms/TelematScheduledBar";
import BaseDialog from "./BaseDialog";
import { showReminderPicker } from "./TelematReminderDialog";

interface Props {
    onFinished: () => void;
}

/** Shows what's for later, of every chat. It stays there under the picker of a new time, with the text being changed. */
export function showLater(): void {
    Modal.createDialog(TelematLaterDialog, {}, undefined, false, true);
}

/**
 * What's for later, of every chat: the messages to come back to, those due first, then the scheduled ones by day, to
 * change, send or delete them.
 */
export default function TelematLaterDialog({ onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const messages = useEventEmitterState(scheduledMessages, SCHEDULED_UPDATE_EVENT, () => scheduledMessages.messages);
    const all = useEventEmitterState(reminders, REMINDERS_UPDATE_EVENT, () => reminders.all);
    const groups = [
        { title: "Due", reminders: all.filter(isDue) },
        { title: "Reminders", reminders: all.filter((r) => r.at !== undefined && !isDue(r)) },
        { title: "To answer", reminders: all.filter((r) => r.at === undefined) },
    ].filter((group) => group.reminders.length > 0);

    useEffect(() => {
        void scheduledMessages.refresh(client);
    }, [client]);

    return (
        <BaseDialog className="mx_TelematScheduledDialog" onFinished={onFinished} title="Reminders and scheduled">
            <div className="mx_Dialog_content mx_TelematScheduled">
                {messages.length === 0 && all.length === 0 && (
                    <div className="mx_TelematScheduledDialog_empty">
                        No reminders and no scheduled messages. “Remind me” in a message's menu brings it back later; the
                        clock by Send sends what you wrote later.
                    </div>
                )}
                {groups.map(({ title, reminders }) => (
                    <section key={title}>
                        <h3>{title}</h3>
                        <ul className="mx_TelematScheduled_list">
                            {reminders.map((reminder) => (
                                <ReminderItem key={reminder.eventId} reminder={reminder} onOpenChat={onFinished} />
                            ))}
                        </ul>
                    </section>
                ))}
                {scheduledByDay(messages).map(({ day, messages }) => (
                    <section key={day}>
                        <h3>To be sent · {day}</h3>
                        <ul className="mx_TelematScheduled_list">
                            {messages.map((message) => (
                                <ScheduledItem key={message.delayId} message={message} onOpenChat={onFinished} />
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </BaseDialog>
    );
}

function ReminderItem({ reminder, onOpenChat }: { reminder: Reminder; onOpenChat: () => void }): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const { roomId, eventId, at } = reminder;
    const room = client.getRoom(roomId);
    const [text, setText] = useState("…");

    useEffect(() => {
        let isCurrent = true;
        void messageText(client, roomId, eventId).then(({ text }) => isCurrent && setText(text));
        return () => {
            isCurrent = false;
        };
    }, [client, roomId, eventId]);

    const open = (): void => {
        onOpenChat();
        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: roomId,
            event_id: eventId,
            highlighted: true,
            metricsTrigger: undefined,
        });
    };
    const done = (): void => {
        void snackbar.run(reminders.remove(eventId), "Done", () => reminders.set(roomId, eventId, at));
    };

    return (
        <li>
            <button type="button" className="mx_TelematScheduledDialog_message" disabled={!room} onClick={open}>
                <RoomAvatar size="36px" room={room ?? undefined} />
                <span className="mx_TelematScheduledDialog_text">
                    <span className="mx_TelematScheduledDialog_chat">{room?.name ?? "A chat you left"}</span>
                    {at !== undefined && <span>{formatSendAt(at)}</span>}
                    <span className="mx_TelematScheduledDialog_body">{text}</span>
                </span>
            </button>
            <div className="mx_TelematScheduledDialog_actions">
                <button type="button" onClick={done}>
                    Done
                </button>
                <button type="button" onClick={() => showReminderPicker(roomId, eventId)}>
                    {at === undefined ? "Set a time" : isDue(reminder) ? "Remind me again" : "Change"}
                </button>
            </div>
        </li>
    );
}

function ScheduledItem({ message, onOpenChat }: { message: ScheduledMessage; onOpenChat: () => void }): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const room = client.getRoom(message.roomId);
    const [editing, setEditing] = useState(false);
    const [confirming, setConfirming] = useState<"send" | "delete" | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const openChat = (): void => {
        onOpenChat();
        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: message.roomId,
            metricsTrigger: undefined,
        });
    };
    const confirm = async (): Promise<void> => {
        setBusy(true);
        setError(null);
        try {
            if (confirming === "send") await scheduledMessages.sendNow(client, message.delayId);
            else await scheduledMessages.cancel(client, message.delayId);
        } catch {
            setError(confirming === "send" ? "Couldn't send the message" : "Couldn't delete the message");
        }
        setBusy(false);
        setConfirming(null);
    };

    if (editing) {
        return <ScheduledEditor message={message} title={room?.name} onDone={() => setEditing(false)} />;
    }
    return (
        <li>
            <button type="button" className="mx_TelematScheduledDialog_message" disabled={!room} onClick={openChat}>
                <RoomAvatar size="36px" room={room ?? undefined} />
                <span className="mx_TelematScheduledDialog_text">
                    <span className="mx_TelematScheduledDialog_chat">{room?.name ?? "A chat you left"}</span>
                    <span>{formatSendTime(message.sendAt)}</span>
                    <span className="mx_TelematScheduledDialog_body">{scheduledMessageText(message)}</span>
                </span>
            </button>
            <div className="mx_TelematScheduledDialog_actions">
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
                            <button type="button" onClick={() => setEditing(true)}>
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
                {error && <span className="mx_TelematScheduledDialog_error">{error}</span>}
            </div>
        </li>
    );
}
