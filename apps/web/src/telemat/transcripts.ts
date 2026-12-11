/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type MediaEventHelper } from "../utils/MediaEventHelper";

/** The content key Telemat marks round video messages with (Telegram's video notes). */
export const CIRCLE_KEY = "org.interferolog.circle";

/** Whether a video is a round video message. */
export function isCircleVideo(event: MatrixEvent): boolean {
    return event.getContent()[CIRCLE_KEY] === true;
}

const transcripts = new Map<string, Promise<string | null>>();

/**
 * The transcript of a voice or round video message, from the homeserver's speech-to-text module. The server
 * transcribes the media it can read itself; encrypted media is sent decrypted from here, and the server keeps the text
 * for every device.
 */
export function getTranscript(
    client: MatrixClient,
    event: MatrixEvent,
    mediaHelper: MediaEventHelper | undefined,
): Promise<string | null> {
    const eventId = event.getId();
    if (!eventId) return Promise.resolve(null);
    let transcript = transcripts.get(eventId);
    if (!transcript) {
        transcript = fetchTranscript(client, eventId, mediaHelper).catch(() => null);
        transcripts.set(eventId, transcript);
        // A failure is tried again when the message is shown next time.
        transcript.then((text) => text === null && transcripts.delete(eventId));
    }
    return transcript;
}

async function fetchTranscript(
    client: MatrixClient,
    eventId: string,
    mediaHelper: MediaEventHelper | undefined,
): Promise<string | null> {
    const base = client.getHomeserverUrl().replace(/\/$/, "");
    const auth = { Authorization: `Bearer ${client.getAccessToken()}` };
    const cached = await fetch(`${base}/_synapse/client/stt/transcript?event_id=${encodeURIComponent(eventId)}`, {
        headers: auth,
    });
    if (cached.ok) return textOf(await cached.json());
    if (!mediaHelper) return null;
    const blob = await mediaHelper.sourceBlob.value;
    const response = await fetch(`${base}/_synapse/client/stt/transcribe`, {
        method: "POST",
        headers: { ...auth, "X-Event-Id": eventId, "Content-Type": blob.type || "application/octet-stream" },
        body: blob,
    });
    return response.ok ? textOf(await response.json()) : null;
}

function textOf(result: { text?: unknown }): string | null {
    return typeof result.text === "string" ? result.text.trim() : null;
}
