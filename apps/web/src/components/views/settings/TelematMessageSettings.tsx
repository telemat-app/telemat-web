/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { ChatFilter } from "@vector-im/compound-web";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { deletedMessages } from "../../../telemat/deletedMessages";
import { snackbar } from "../../../telemat/snackbar";
import { setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import { SettingsSubsection } from "./shared/SettingsSubsection";

const UNDO_SEND_CHOICES: [value: NonNullable<TelematSettings["undo_send"]>, label: string][] = [
    ["bridged", "Other messengers"],
    ["all", "All chats"],
    ["off", "Off"],
];

/** Settings → Preferences: how messages are sent, and what happens to deleted ones. */
export function TelematMessageSettings(): JSX.Element {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const undoSend = settings.undo_send ?? "bridged";

    return (
        <SettingsSubsection heading="Messages">
            <div className="mx_TelematTranscriptionSettings_languages">
                <b>Undo sending</b>
                <p>
                    A text waits 5 seconds before it goes, with “Undo” next to it. Most useful in chats on other
                    messengers, where a sent message can't always be taken back.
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
            {deletedMessages.isSupported && <KeepDeleted settings={settings} />}
        </SettingsSubsection>
    );
}

function KeepDeleted({ settings }: { settings: TelematSettings }): JSX.Element {
    const client = useMatrixClientContext();
    const isOn = settings.keep_deleted ?? deletedMessages.isOnByDefault;
    const [confirming, setConfirming] = useState(false);

    return (
        <div className="mx_TelematTranscriptionSettings_languages">
            <b>Keep deleted messages</b>
            <p>
                A message deleted in one of your chats still shows as deleted, but “Show deleted message” in its menu
                shows what it said. Your server keeps the copies, for you alone: you see them on all your devices, and
                nobody else knows. Messages that disappear by a chat's timer aren't kept.
            </p>
            <div className="mx_TelematTranscriptionSettings_chips" role="group" aria-label="Keep deleted messages">
                {[true, false].map((value) => (
                    <ChatFilter
                        key={String(value)}
                        selected={isOn === value}
                        aria-pressed={isOn === value}
                        onClick={() => void setTelematSetting("keep_deleted", value)}
                    >
                        {value ? "On" : "Off"}
                    </ChatFilter>
                ))}
                <ChatFilter
                    onClick={() => {
                        if (confirming) void snackbar.run(deletedMessages.erase(client), "All copies deleted");
                        setConfirming(!confirming);
                    }}
                    onBlur={() => setConfirming(false)}
                >
                    {confirming ? "Delete them all? Can't be undone" : "Delete all copies"}
                </ChatFilter>
            </div>
        </div>
    );
}
