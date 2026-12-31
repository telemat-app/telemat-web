/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import { formatSendAt, schedulePresets } from "../../../telemat/scheduled";

interface Props {
    /** The time a scheduled message has already, to change it from there; else the next morning is offered. */
    initial?: number;
    /** With the time to send at, in ms since the epoch, or nothing when cancelled. */
    onFinished: (sendAt?: number) => void;
}

/** The value of a datetime-local input for a time. */
export function toInputValue(time: number): string {
    const date = new Date(time);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
}

/** Picks when to send a scheduled message. */
export default function TelematScheduleDialog({ initial, onFinished }: Props): JSX.Element {
    const [presets] = useState(() => schedulePresets());
    const [value, setValue] = useState(() => toInputValue(initial ?? presets[0].time));
    const sendAt = new Date(value).getTime();
    const valid = Number.isFinite(sendAt) && sendAt > Date.now();

    return (
        <BaseDialog className="mx_TelematScheduleDialog" onFinished={() => onFinished()} title="Schedule message">
            <div className="mx_Dialog_content">
                <div className="mx_TelematScheduleDialog_presets">
                    {presets.map(({ label, time }) => (
                        // Picks the time below, to correct it from there.
                        <button
                            key={label}
                            type="button"
                            aria-pressed={value === toInputValue(time)}
                            onClick={() => setValue(toInputValue(time))}
                        >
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
