/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ChatFilter } from "@vector-im/compound-web";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import { SettingsSubsection } from "./shared/SettingsSubsection";

const UNDO_SEND_CHOICES: [value: NonNullable<TelematSettings["undo_send"]>, label: string][] = [
    ["bridged", "Other messengers"],
    ["all", "All chats"],
    ["off", "Off"],
];

/** Settings → Preferences: how messages are sent. */
export function TelematMessageSettings(): JSX.Element {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const undoSend = settings.undo_send ?? "bridged";

    return (
        <SettingsSubsection heading="Sending messages">
            <div className="mx_TelematTranscriptionSettings_languages">
                <b>Undo sending</b>
                <p>
                    A text waits 5 seconds before it goes, with “Undo” next to it, which puts it back in the message box.
                    Most useful in chats on other messengers, where a sent message can't always be taken back.
                </p>
                <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label="Undo sending">
                    {UNDO_SEND_CHOICES.map(([value, label]) => (
                        <ChatFilter
                            key={value}
                            selected={undoSend === value}
                            aria-pressed={undoSend === value}
                            onClick={() => void setTelematSetting("undo_send", value)}
                        >
                            {label}
                        </ChatFilter>
                    ))}
                </div>
            </div>
        </SettingsSubsection>
    );
}
