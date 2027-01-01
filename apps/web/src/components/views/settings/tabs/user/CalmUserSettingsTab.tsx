/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ChatFilter } from "@vector-im/compound-web";

import { useMatrixClientContext } from "../../../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../../../hooks/useAccountData";
import { useEventEmitterState } from "../../../../../hooks/useEventEmitter";
import { DefaultTagID } from "../../../../../stores/room-list-v3/skip-list/tag";
import {
    calm,
    CALM_UPDATE_EVENT,
    type CalmSettings,
    DEFAULT_EVENING,
    describeUntil,
    DIGESTS,
    focusOptions,
    setCalm,
} from "../../../../../telemat/calm";
import { type TelematSettings } from "../../../../../telemat/settings";
import { snackbar } from "../../../../../telemat/snackbar";
import Field from "../../../elements/Field";
import ToggleSwitch from "../../../elements/ToggleSwitch";
import { SettingsSection } from "../../shared/SettingsSection";
import { SettingsSubsection } from "../../shared/SettingsSubsection";
import SettingsTab from "../SettingsTab";

const save = (values: Partial<CalmSettings>): void =>
    void setCalm(values).catch(() => snackbar.show({ text: "Couldn't save it. Check your connection and try again." }));

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }): JSX.Element {
    return (
        <div className="mx_TelematTranscriptionSettings_row">
            <span>{label}</span>
            <ToggleSwitch checked={on} title={label} onChange={onChange} />
        </div>
    );
}

/** Settings → Calm: what makes the app quieter, each part on its own. */
export default function CalmUserSettingsTab(): JSX.Element {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never).calm ?? {};
    const { isFocused, focusUntil } = useEventEmitterState(calm, CALM_UPDATE_EVENT, () => calm.state);
    const favourites = client.getVisibleRooms().filter((room) => !!room.tags[DefaultTagID.Favourite]).length;
    const digest = (settings.digest ?? []).join();

    return (
        <SettingsTab>
            <SettingsSection>
                <SettingsSubsection
                    heading="Focus"
                    description="Only your favourite chats are listed and notify. Calls still ring, and nothing is lost: the others are back when it ends."
                >
                    {isFocused ? (
                        <div className="mx_TelematTranscriptionSettings_chips">
                            <ChatFilter selected aria-pressed onClick={() => save({ focus: { on: false } })}>
                                {`On ${describeUntil(focusUntil)}. End it`}
                            </ChatFilter>
                        </div>
                    ) : favourites === 0 ? (
                        <p className="mx_TelematWallpaperPicker_hint">
                            First mark the chats you want to keep as favourites, in their menus.
                        </p>
                    ) : (
                        <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label="Focus for">
                            {focusOptions().map(({ label, until }) => (
                                <ChatFilter
                                    key={label}
                                    selected={false}
                                    onClick={() => save({ focus: { on: true, until } })}
                                >
                                    {label}
                                </ChatFilter>
                            ))}
                        </div>
                    )}
                </SettingsSubsection>
                <SettingsSubsection
                    heading="Groups and channels"
                    description="When they notify. People who write to you, mentions and calls always come at once."
                >
                    <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label="Groups notify">
                        {DIGESTS.map(([label, times]) => (
                            <ChatFilter
                                key={label}
                                selected={digest === times.join()}
                                aria-pressed={digest === times.join()}
                                onClick={() => save({ digest: times })}
                            >
                                {label}
                            </ChatFilter>
                        ))}
                    </div>
                    {digest && (
                        <p className="mx_TelematWallpaperPicker_hint">
                            {`One notification for all of them, at ${settings.digest!.join(", ")}.`}
                        </p>
                    )}
                </SettingsSubsection>
                <SettingsSubsection
                    heading="Evening"
                    description="Warmer colours, and dots instead of numbers, every day at these times."
                >
                    <Switch
                        label="Evening mode"
                        on={!!settings.evening}
                        onChange={(on) => save({ evening: on ? DEFAULT_EVENING : undefined })}
                    />
                    {settings.evening && (
                        <div className="mx_TelematQuietHours_times">
                            {(["from", "to"] as const).map((end) => (
                                <Field
                                    key={end}
                                    type="time"
                                    label={end === "from" ? "From" : "To"}
                                    value={settings.evening![end]}
                                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                                        e.target.value &&
                                        save({ evening: { ...settings.evening!, [end]: e.target.value } })
                                    }
                                />
                            ))}
                        </div>
                    )}
                </SettingsSubsection>
                <SettingsSubsection heading="Chat list">
                    <Switch
                        label="Dots instead of unread numbers"
                        on={!!settings.dots}
                        onChange={(dots) => save({ dots })}
                    />
                    <Switch
                        label="Names only, without messages"
                        on={!!settings.hide_previews}
                        onChange={(hide_previews) => save({ hide_previews })}
                    />
                </SettingsSubsection>
            </SettingsSection>
        </SettingsTab>
    );
}
