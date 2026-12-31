/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useState } from "react";
import { ChatFilter } from "@vector-im/compound-web";
import ChevronDownIcon from "@vector-im/compound-design-tokens/assets/web/icons/chevron-down";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { SDKContext } from "../../../contexts/SDKContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { UPDATE_TOP_LEVEL_SPACES } from "../../../stores/spaces";
import { ALL_CHATS, DAY_NAMES, describeHours, type NotifyHours } from "../../../telemat/quietHours";
import { getTelematSettings, setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import Field from "../elements/Field";
import ToggleSwitch from "../elements/ToggleSwitch";
import { SettingsSubsection } from "./shared/SettingsSubsection";

const WORK_HOURS: NotifyHours = { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" };

/** Settings → Notifications: when the chats of each tab notify. */
export function TelematQuietHours(): JSX.Element {
    const client = useMatrixClientContext();
    const { spaceStore } = useContext(SDKContext);
    const hours = useAccountData<TelematSettings>(client, "app.telemat.settings" as never).notify_hours ?? {};
    const spaces = useEventEmitterState(spaceStore, UPDATE_TOP_LEVEL_SPACES, () => spaceStore.spacePanelSpaces);
    const [open, setOpen] = useState<string>();
    const tabs = [
        { id: ALL_CHATS, name: "All chats" },
        ...spaces.map((space) => ({ id: space.roomId, name: space.name })),
    ];

    const change = (id: string, value: NotifyHours | undefined): void => {
        const { [id]: _before, ...rest } = getTelematSettings().notify_hours ?? {};
        void setTelematSetting("notify_hours", value ? { ...rest, [id]: value } : rest);
    };

    return (
        <SettingsSubsection
            heading="Quiet hours"
            description="When chats notify, on all your devices. A messenger with its own hours doesn't follow those of all chats. Calls always ring, and messages still count as unread."
        >
            <ul className="mx_TelematQuietHours">
                {tabs.map(({ id, name }) => (
                    <li key={id}>
                        <button
                            type="button"
                            className="mx_TelematQuietHours_tab"
                            aria-expanded={open === id}
                            onClick={() => setOpen(open === id ? undefined : id)}
                        >
                            <span>{name}</span>
                            <span className="mx_TelematQuietHours_value">
                                {hours[id]
                                    ? describeHours(hours[id])
                                    : id !== ALL_CHATS && hours[ALL_CHATS]
                                      ? "Like all chats"
                                      : "Always"}
                            </span>
                            <ChevronDownIcon width={20} height={20} aria-hidden />
                        </button>
                        {open === id && (
                            <HoursEditor name={name} hours={hours[id]} onChange={(value) => change(id, value)} />
                        )}
                    </li>
                ))}
            </ul>
        </SettingsSubsection>
    );
}

function HoursEditor({
    name,
    hours,
    onChange,
}: {
    name: string;
    hours?: NotifyHours;
    onChange: (hours: NotifyHours | undefined) => void;
}): JSX.Element {
    return (
        <div className="mx_TelematQuietHours_editor">
            <div className="mx_TelematTranscriptionSettings_row">
                <span>Notify only at set times</span>
                <ToggleSwitch
                    checked={!!hours}
                    title={`${name}: notify only at set times`}
                    onChange={(on) => onChange(on ? WORK_HOURS : undefined)}
                />
            </div>
            {hours && (
                <>
                    <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label="Days">
                        {DAY_NAMES.map((label, i) => {
                            const isOn = hours.days.includes(i + 1);
                            const days = isOn ? hours.days.filter((day) => day !== i + 1) : [...hours.days, i + 1];
                            return (
                                <ChatFilter
                                    key={label}
                                    selected={isOn}
                                    aria-pressed={isOn}
                                    onClick={() => onChange({ ...hours, days: days.sort() })}
                                >
                                    {label}
                                </ChatFilter>
                            );
                        })}
                    </div>
                    <div className="mx_TelematQuietHours_times">
                        {(["from", "to"] as const).map((end) => (
                            <Field
                                key={end}
                                type="time"
                                label={end === "from" ? "From" : "To"}
                                value={hours[end]}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                    e.target.value && onChange({ ...hours, [end]: e.target.value })
                                }
                            />
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
