/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { SettingsSubsection, SettingsSubsectionText } from "./shared/SettingsSubsection";

/** The same as in the Android app (WhatsSyncedSheet.kt), but for what's only on this device. */
const WHATS_SYNCED: [title: string, text: string][] = [
    [
        "On all your devices",
        "Chats and messages, what you've read, pinned, muted and archived chats, the text you're writing, scheduled messages with their files, reminders, quick replies, people you joined into one, quiet hours, copies of deleted messages, and the settings for undo, photo groups, transcription and translation.",
    ],
    [
        "With your other messengers",
        "Messages, replies, reactions, edits and deletions go both ways, as far as the messenger allows it, and so does what you've read. Pinning and archiving go both ways with Telegram and WhatsApp.",
    ],
    [
        "Only in Telemat",
        "Your other messengers never learn about reminders, drafts, quick replies, translations, or copies of deleted messages. A scheduled message reaches them when it's sent. A chat you remove from Telemat stays there; one deleted there is kept here, in Archived chats (not yet with Signal).",
    ],
    [
        "Only in this browser",
        "Photos and files you attached but haven't sent, until Telemat is closed or reloaded. Theme, colour and text size.",
    ],
];

/** Settings → Help & About: what goes where, so that nothing is a surprise. */
export function TelematWhatsSynced(): JSX.Element {
    return (
        <SettingsSubsection heading="What's synced">
            {WHATS_SYNCED.map(([title, text]) => (
                <SettingsSubsectionText key={title}>
                    <b>{title}</b>
                    <p>{text}</p>
                </SettingsSubsectionText>
            ))}
        </SettingsSubsection>
    );
}
