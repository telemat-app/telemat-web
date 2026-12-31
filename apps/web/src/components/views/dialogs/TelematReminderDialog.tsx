/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import Modal from "../../../Modal";
import { describeReminder, isDue, reminderPresets, reminders } from "../../../telemat/reminders";
import { formatSendAt } from "../../../telemat/scheduled";
import { snackbar } from "../../../telemat/snackbar";
import Field from "../elements/Field";
import BaseDialog from "./BaseDialog";
import { toInputValue } from "./TelematScheduleDialog";

interface Props {
    roomId: string;
    eventId: string;
    onFinished: () => void;
}

/** Asks when to be reminded of a message, over whatever is open. */
export function showReminderPicker(roomId: string, eventId: string): void {
    Modal.createDialog(TelematReminderDialog, { roomId, eventId }, undefined, false, true);
}

/** When to be reminded of a message. One tap does it, and it can be undone. */
export default function TelematReminderDialog({ roomId, eventId, onFinished }: Props): JSX.Element {
    const [presets] = useState(() => reminderPresets());
    const [before] = useState(() => reminders.of(eventId));
    const [value, setValue] = useState<string>();
    const picked = value ? new Date(value).getTime() : NaN;
    const valid = picked > Date.now();

    /** Back to how it was. */
    const undo = (): Promise<void> =>
        before ? reminders.set(roomId, eventId, before.at) : reminders.remove(eventId);
    const set = (at?: number): void => {
        onFinished();
        const done = at ? `You'll be reminded ${formatSendAt(at)}` : "Kept as to answer";
        void snackbar.run(reminders.set(roomId, eventId, at), done, undo);
    };
    const remove = (): void => {
        onFinished();
        void snackbar.run(reminders.remove(eventId), "Reminder removed", undo);
    };

    return (
        <BaseDialog
            className="mx_TelematScheduleDialog"
            onFinished={onFinished}
            title={before && !isDue(before) ? describeReminder(before) : "Remind me"}
        >
            <div className="mx_Dialog_content">
                <div className="mx_TelematScheduleDialog_presets">
                    {presets.map(({ label, time }) => (
                        <button key={label} type="button" onClick={() => set(time)}>
                            <span>{label}</span>
                            <span className="mx_TelematScheduleDialog_presetTime">{formatSendAt(time)}</span>
                        </button>
                    ))}
                    {value === undefined ? (
                        <button type="button" onClick={() => setValue(toInputValue(before?.at ?? presets[0].time))}>
                            Pick a time…
                        </button>
                    ) : (
                        <>
                            <Field
                                type="datetime-local"
                                label="Remind me on"
                                value={value}
                                autoFocus
                                min={toInputValue(Date.now())}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
                            />
                            <button type="button" disabled={!valid} onClick={() => set(picked)}>
                                {valid ? `Remind me ${formatSendAt(picked)}` : "Pick a time in the future"}
                            </button>
                        </>
                    )}
                    {!(before && before.at === undefined) && (
                        <button type="button" onClick={() => set()}>
                            <span>No time, just to answer</span>
                            <span className="mx_TelematScheduleDialog_presetTime">under Unanswered</span>
                        </button>
                    )}
                    {before && (
                        <button type="button" className="mx_TelematScheduleDialog_remove" onClick={remove}>
                            Remove the reminder
                        </button>
                    )}
                </div>
            </div>
        </BaseDialog>
    );
}
