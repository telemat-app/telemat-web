/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ChatFilter } from "@vector-im/compound-web";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import ToggleSwitch from "../elements/ToggleSwitch";
import { SettingsSubsection } from "./shared/SettingsSubsection";
import {
    setServerTranscription,
    setTelematSetting,
    type TelematSettings,
    TRANSCRIPTION_LANGUAGES,
} from "../../../telemat/settings";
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
            <LanguageChoice
                title="Languages you speak"
                description="Voice messages are written in the likeliest of these. None picked: any language."
                picked={settings.transcription_languages ?? []}
                onChange={(codes) => void setTelematSetting("transcription_languages", codes)}
            />
            <LanguageChoice
                title="Never written as"
                description="E.g. Russian, so Ukrainian speech isn't written in Russian. Texts made before stay as they are."
                picked={settings.transcription_excluded ?? []}
                onChange={(codes) => void setTelematSetting("transcription_excluded", codes)}
            />
        </SettingsSubsection>
    );
}

/** Languages to pick for transcription, as chips. */
function LanguageChoice({
    title,
    description,
    picked,
    onChange,
}: {
    title: string;
    description: string;
    picked: string[];
    onChange: (codes: string[]) => void;
}): JSX.Element {
    return (
        <div className="mx_TelematTranscriptionSettings_languages">
            <b>{title}</b>
            <p>{description}</p>
            <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label={title}>
                {TRANSCRIPTION_LANGUAGES.map(([code, name]) => (
                    <ChatFilter
                        key={code}
                        selected={picked.includes(code)}
                        aria-pressed={picked.includes(code)}
                        onClick={() =>
                            onChange(picked.includes(code) ? picked.filter((c) => c !== code) : [...picked, code])
                        }
                    >
                        {name}
                    </ChatFilter>
                ))}
            </div>
        </div>
    );
}
