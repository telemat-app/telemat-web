/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/**
 * A call made on Telegram or WhatsApp, which the bridge sends as a notice like "Video call missed" or "Call ended
 * (2 minutes and 5 seconds)": the timeline shows it as a call, like the messenger does.
 */
export interface BridgedCall {
    isVideo: boolean;
    /** "ringing": a WhatsApp call the bridge posted while it rang, which hasn't been logged as ended. */
    outcome: "ended" | "missed" | "declined" | "ringing";
    /** How long the call lasted, as "m:ss", when it connected. */
    duration?: string;
}

const CALL_NOTICE = /^(Video call|Call) (ended|missed|rejected|disconnected)(?: \((.+)\))?$/;
const CALL_STARTED_NOTICE = /^Started a (video )?call$/;
const WHATSAPP_RINGING = /^Incoming (video )?call\. Use the WhatsApp app to answer\.$/;
const DURATION_PART = /(\d+) (hour|minute|second)/g;

/** WhatsApp's "Incoming call. Use the WhatsApp app to answer.", which the bridge edits into how it ended. */
export function parseRingingCall(body: string): BridgedCall | undefined {
    const match = WHATSAPP_RINGING.exec(body.trim());
    return match ? { isVideo: !!match[1], outcome: "ringing" } : undefined;
}

export function parseBridgedCall(body: string): BridgedCall | undefined {
    const match = CALL_NOTICE.exec(body.trim());
    if (!match) return undefined;
    const [, kind, outcome, duration] = match;
    return {
        isVideo: kind === "Video call",
        outcome: outcome === "missed" ? "missed" : outcome === "rejected" ? "declined" : "ended",
        duration: duration ? formatDuration(duration) : undefined,
    };
}

/** A short line for the room list, e.g. "📞 Missed call" or "📹 Video call · 2:05". */
export function bridgedCallPreview(body: string): string | undefined {
    const call = parseBridgedCall(body) ?? parseRingingCall(body);
    if (!call) return undefined;
    if (call.outcome === "ringing") return `${call.isVideo ? "📹" : "📞"} Incoming ${call.isVideo ? "video call" : "call"}`;
    const kind = call.isVideo ? "video call" : "call";
    const title =
        call.outcome === "missed" ? `Missed ${kind}` : call.outcome === "declined" ? `Declined ${kind}` : kind[0].toUpperCase() + kind.slice(1);
    return `${call.isVideo ? "📹" : "📞"} ${title}${call.duration ? ` · ${call.duration}` : ""}`;
}

/**
 * The notice the bridge sends when a Telegram call starts ringing: Telegram adds the call to the chat when it's over,
 * which the bridge sends as well, so the timeline leaves this one out.
 */
export function isCallStartedNotice(body: string): boolean {
    return CALL_STARTED_NOTICE.test(body.trim());
}

/** "1 hour, 2 minutes and 5 seconds" -> "1:02:05", "48 seconds" -> "0:48". */
function formatDuration(text: string): string {
    let seconds = 0;
    for (const [, value, unit] of text.matchAll(DURATION_PART)) {
        seconds += Number(value) * (unit === "hour" ? 3600 : unit === "minute" ? 60 : 1);
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, "0");
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export type MediaKind = "Image" | "Video" | "Sticker" | "Voice message" | "Audio" | "File" | "Media";

/**
 * Media a bridge couldn't bring over, which it sends as a notice like "Failed to bridge photo, please view it on the
 * WhatsApp app", followed by the caption: shown as a small badge for the media, and the caption as what was written.
 */
export interface BridgedMediaFailure {
    kind: MediaKind;
    /** The bridge is still asking the phone for it ("Old photo. Media will be requested…"). */
    isPending: boolean;
    caption?: string;
}

const MEDIA_FAILED = /^Failed to (?:bridge|download|reupload) ([a-z ]+?)(?:,| after|:| from|\.|$)/;
const MEDIA_PENDING = /^Old ([a-z ]+?)\. Media will be requested/;

export function parseBridgedMediaFailure(body: string): BridgedMediaFailure | undefined {
    const separator = body.indexOf("\n\n");
    const notice = separator >= 0 ? body.slice(0, separator) : body;
    const failed = MEDIA_FAILED.exec(notice);
    const pending = failed ? null : MEDIA_PENDING.exec(notice);
    const kind = (failed ?? pending)?.[1];
    if (!kind) return undefined;
    const caption = separator >= 0 ? body.slice(separator + 2).trim() : "";
    return { kind: mediaKind(kind), isPending: !!pending, caption: caption || undefined };
}

function mediaKind(kind: string): MediaKind {
    if (kind.startsWith("photo") || kind.startsWith("image") || kind.startsWith("gif")) return "Image";
    if (kind.startsWith("video")) return "Video";
    if (kind.startsWith("sticker")) return "Sticker";
    if (kind.startsWith("voice")) return "Voice message";
    if (kind.startsWith("audio")) return "Audio";
    if (kind.startsWith("file") || kind.startsWith("document")) return "File";
    return "Media";
}

/** A short line for the room list, e.g. "Image · not bridged · See you there!". */
export function bridgedMediaFailurePreview(body: string): string | undefined {
    const failure = parseBridgedMediaFailure(body);
    if (!failure) return undefined;
    return [failure.kind, failure.isPending ? "requested from the phone" : "not bridged", failure.caption?.replace(/\n/g, " ")]
        .filter(Boolean)
        .join(" · ");
}

/** What a voice message's text sent along with it starts with (the app's "Send voice messages with text"). */
export const AUTO_TRANSCRIPT_PREFIX = "Auto-transcription:";

/** The text of an auto-transcription message, without its prefix, or undefined for any other message. */
export function autoTranscriptText(body: string): string | undefined {
    return body.startsWith(AUTO_TRANSCRIPT_PREFIX) ? body.slice(AUTO_TRANSCRIPT_PREFIX.length).trim() : undefined;
}

// The bridge bots and the users they puppet, e.g. @whatsappbot or @telegram_123.
const BRIDGE_USER = /^@(telegram|whatsapp|signal|instagram|messenger)(?:_.+|bot):/;
const CHAT_DETAILS = new Set(["m.room.name", "m.room.topic", "m.room.avatar"]);

/**
 * A bridge keeping a chat's name, topic or picture in step with the messenger, like "changed the room name from
 * +4219… (WA) to +4219…": noise in a private chat, so the timeline leaves it out. In a group, someone renaming it on
 * Telegram or WhatsApp is still shown; only the bridge bot's own updates are left out there.
 */
export function isBridgeChatUpdate(type: string, sender: string | undefined, isPrivateChat: boolean): boolean {
    if (!CHAT_DETAILS.has(type) || !sender) return false;
    const match = BRIDGE_USER.exec(sender);
    if (!match) return false;
    return isPrivateChat || sender.startsWith(`@${match[1]}bot:`);
}
