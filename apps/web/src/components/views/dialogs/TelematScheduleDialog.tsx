/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import { formatSendAt } from "../../../telemat/scheduled";

interface Props {
    /** With the time to send at, in ms since the epoch, or nothing when cancelled. */
    onFinished: (sendAt?: number) => void;
}

/** The value of a datetime-local input for a time. */
function toInputValue(time: number): string {
    const date = new Date(time);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
}

function presets(): { label: string; time: number }[] {
    const now = new Date();
    const inAnHour = now.getTime() + 60 * 60 * 1000;
    const tonight = new Date(now);
    tonight.setHours(20, 0, 0, 0);
    const tomorrowMorning = new Date(now);
    tomorrowMorning.setDate(now.getDate() + 1);
    tomorrowMorning.setHours(9, 0, 0, 0);
    return [
        { label: "In 1 hour", time: inAnHour },
        ...(tonight.getTime() > now.getTime() + 5 * 60 * 1000 ? [{ label: "Tonight", time: tonight.getTime() }] : []),
        { label: "Tomorrow morning", time: tomorrowMorning.getTime() },
    ];
}

/** Picks when to send a scheduled message. */
export default function TelematScheduleDialog({ onFinished }: Props): JSX.Element {
    const [value, setValue] = useState(toInputValue(Date.now() + 60 * 60 * 1000));
    const sendAt = new Date(value).getTime();
    const valid = Number.isFinite(sendAt) && sendAt > Date.now();

    return (
        <BaseDialog className="mx_TelematScheduleDialog" onFinished={() => onFinished()} title="Schedule message">
            <div className="mx_Dialog_content">
                <div className="mx_TelematScheduleDialog_presets">
                    {presets().map(({ label, time }) => (
                        <button key={label} onClick={() => onFinished(time)}>
                            <span>{label}</span>
                            <span className="mx_TelematScheduleDialog_presetTime">{formatSendAt(time)}</span>
                        </button>
                    ))}
                </div>
                <Field
                    type="datetime-local"
                    label="Send on"
                    value={value}
                    min={toInputValue(Date.now())}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
                />
            </div>
            <DialogButtons
                primaryButton={valid ? `Send ${formatSendAt(sendAt)}` : "Pick a time in the future"}
                primaryDisabled={!valid}
                onPrimaryButtonClick={() => onFinished(sendAt)}
                onCancel={() => onFinished()}
            />
        </BaseDialog>
    );
}
