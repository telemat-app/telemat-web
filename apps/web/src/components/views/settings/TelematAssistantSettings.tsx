/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { assistant } from "../../../telemat/assistant";
import { askServerAssistant } from "../../../telemat/assistantConsent";
import { setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import Field from "../elements/Field";
import ToggleSwitch from "../elements/ToggleSwitch";
import { SettingsSubsection } from "./shared/SettingsSubsection";

/** Settings → Preferences: the server's language model, where the homeserver has it. */
export function TelematAssistantSettings(): JSX.Element | null {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    if (!assistant.isAvailable) return null;
    const enabled = settings.server_assistant === true;

    return (
        <SettingsSubsection heading="Translate and catch me up">
            <div className="mx_TelematTranscriptionSettings_row">
                <div>
                    <b>Translate and sum up on Telemat's server</b>
                    <p>
                        {enabled
                            ? "On: messages you translate or want to catch up on go to the server's language model, unencrypted. They aren't kept there."
                            : settings.server_assistant === false
                              ? "Off: “Translate” in a message's menu and “Catch me up” in a chat with many unread messages are hidden."
                              : "“Translate” is in a message's menu, “Catch me up” in a chat with many unread messages. The first time in an encrypted chat, you're asked before anything is sent."}
                    </p>
                </div>
                <ToggleSwitch
                    checked={enabled}
                    title="Translate and sum up on Telemat's server"
                    onChange={(on) => void (on ? askServerAssistant() : setTelematSetting("server_assistant", false))}
                />
            </div>
            {enabled && (
                <div className="mx_TelematTranscriptionSettings_row">
                    <div>
                        <b>Sum up my calls</b>
                        <p>
                            After a call with transcription, its summary is put on top of the transcript in the chat. The
                            last one to leave the call posts them.
                        </p>
                    </div>
                    <ToggleSwitch
                        checked={settings.call_summary === true}
                        title="Sum up my calls"
                        onChange={(on) => void setTelematSetting("call_summary", on)}
                    />
                </div>
            )}
            {settings.server_assistant !== false && (
                <Field
                    element="select"
                    label="Translate into"
                    value={assistant.language}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        void setTelematSetting("assistant_language", e.target.value)
                    }
                >
                    {assistant.languageNames.map(([code, name]) => (
                        <option key={code} value={code}>
                            {name}
                        </option>
                    ))}
                </Field>
            )}
        </SettingsSubsection>
    );
}
