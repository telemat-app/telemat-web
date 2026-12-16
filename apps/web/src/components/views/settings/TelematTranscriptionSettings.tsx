/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import ToggleSwitch from "../elements/ToggleSwitch";
import { SettingsSubsection } from "./shared/SettingsSubsection";
import { setServerTranscription, setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import { askServerTranscription } from "../../../telemat/transcriptionConsent";

/** Settings → Preferences: whether audio may go to the server's speech-to-text, and texts after voice messages. */
export function TelematTranscriptionSettings(): JSX.Element {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const server = settings.server_transcription === true;
    const sendText = settings.send_voice_transcript === true;

    return (
        <SettingsSubsection heading="Transcription">
            <div className="mx_TelematTranscriptionSettings_row">
                <div>
                    <b>Transcribe on Telemat's server</b>
                    <p>
                        {server
                            ? "On: audio of encrypted voice messages and your voice in calls goes to the server's Whisper, unencrypted. It isn't kept there."
                            : "Off: you see texts others shared, but nothing you hear or say is sent to be transcribed."}
                    </p>
                </div>
                <ToggleSwitch
                    checked={server}
                    title="Transcribe on Telemat's server"
                    onChange={(on) => void (on ? askServerTranscription() : setServerTranscription(false))}
                />
            </div>
            <div className="mx_TelematTranscriptionSettings_row">
                <div>
                    <b>Send voice messages with text</b>
                    <p>
                        After a voice message, you get its text to check, change or not send. Sent as a message marked
                        "Auto-transcription:", so people on WhatsApp and other messengers can read it too.
                    </p>
                </div>
                <ToggleSwitch
                    checked={sendText}
                    title="Send voice messages with text"
                    onChange={async (on) => {
                        // The text comes from the server's speech-to-text, so it's turned on with it.
                        if (on && !server && !(await askServerTranscription())) return;
                        await setTelematSetting("send_voice_transcript", on);
                    }}
                />
            </div>
        </SettingsSubsection>
    );
}
