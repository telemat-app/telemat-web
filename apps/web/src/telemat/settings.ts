/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import type { CalmSettings } from "./calm";
import type { Wallpaper } from "./wallpaper";
import { MatrixClientPeg } from "../MatrixClientPeg";
import type { NotifyHours } from "./quietHours";

/** Telemat's settings that follow the account to every device and app (telemat-server docs/FORMAT.md). */
const SETTINGS_TYPE = "app.telemat.settings";

export interface TelematSettings {
    /** Send voice messages with their transcript as a second message, once the user checked it. */
    send_voice_transcript?: boolean;
    /**
     * Send audio to the homeserver's speech-to-text (Whisper), which works on it unencrypted: voice and video messages
     * of encrypted rooms, and the user's own voice in calls. Off by default.
     */
    server_transcription?: boolean;
    /**
     * Send texts of encrypted chats to the homeserver's language model, for translations and summaries. Unset, the user
     * is asked the first time; false hides both.
     */
    server_assistant?: boolean;
    /** ISO 639-1 code of what translations and summaries are written in; by default the app's language. */
    assistant_language?: string;
    /** Put a summary by the language model on top of a call's transcript; needs `server_assistant`. Off by default. */
    call_summary?: boolean;
    /** How calls are recorded, once the user recorded one: with the picture or only the sound, and where it goes. */
    call_recording?: { picture: boolean; to: "chat" | "device" };
    /** How albums are shown. */
    photo_groups?: "auto" | "gallery" | "collapsed";
    /** Where messages wait a few seconds before they're sent, with an "Undo". By default in bridged chats. */
    undo_send?: "off" | "bridged" | "all";
    /** Whether the homeserver keeps copies of messages deleted in the user's chats, for them alone. */
    keep_deleted?: boolean;
    /** The ornament behind the messages of all chats, and those of chats with their own, by room ID. */
    wallpaper?: Wallpaper;
    chat_wallpapers?: Record<string, string>;
    /** The user's own names for chats, by room ID. */
    chat_names?: Record<string, string>;
    /** What makes the app calmer. */
    calm?: CalmSettings;
    /** Birthdays, by a chat with the person, and whether to remind of them the day before too. */
    birthdays?: Record<string, string>;
    birthday_day_before?: boolean;
    /** Texts sent often, put in the message box from its menu. */
    quick_replies?: string[];
    /** When chats notify, by the room ID of their tab's space, or "all" for those in none of these; else always. */
    notify_hours?: Record<string, NotifyHours>;
    /** ISO 639-1 codes of the languages the user's voice messages are in: speech is taken to be in one of them. */
    transcription_languages?: string[];
    /** Languages speech is never taken to be in, e.g. Russian, so Ukrainian isn't written as Russian. */
    transcription_excluded?: string[];
}

/** The languages offered for transcription, by their ISO 639-1 codes, which Whisper knows them by. */
export const TRANSCRIPTION_LANGUAGES: [code: string, name: string][] = [
    ["uk", "Ukrainian"],
    ["en", "English"],
    ["ru", "Russian"],
    ["cs", "Czech"],
    ["sk", "Slovak"],
    ["pl", "Polish"],
    ["de", "German"],
    ["fr", "French"],
    ["es", "Spanish"],
    ["it", "Italian"],
    ["pt", "Portuguese"],
    ["nl", "Dutch"],
    ["tr", "Turkish"],
    ["vi", "Vietnamese"],
    ["ar", "Arabic"],
    ["zh", "Chinese"],
    ["ja", "Japanese"],
];

export function getTelematSettings(): TelematSettings {
    // A type the js-sdk doesn't know, so it's looked up untyped.
    const event = MatrixClientPeg.get()?.getAccountData(SETTINGS_TYPE as never);
    return (event?.getContent() as TelematSettings | undefined) ?? {};
}

export async function setTelematSetting<K extends keyof TelematSettings>(
    key: K,
    value: TelematSettings[K],
): Promise<void> {
    const content = { ...getTelematSettings(), [key]: value };
    await MatrixClientPeg.safeGet().setAccountData(SETTINGS_TYPE as never, content as never);
}

/** Changes several of them, or part of one. */
export async function changeTelematSettings(edit: (settings: TelematSettings) => TelematSettings): Promise<void> {
    await MatrixClientPeg.safeGet().setAccountData(SETTINGS_TYPE as never, edit(getTelematSettings()) as never);
}

/** Turns server transcription on or off; sending voice messages with text needs it, so it's turned off with it. */
export async function setServerTranscription(enabled: boolean): Promise<void> {
    const content: TelematSettings = { ...getTelematSettings(), server_transcription: enabled };
    if (!enabled) content.send_voice_transcript = false;
    await MatrixClientPeg.safeGet().setAccountData(SETTINGS_TYPE as never, content as never);
}
