/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent, RelationType } from "matrix-js-sdk/src/matrix";

import { type MediaEventHelper } from "../utils/MediaEventHelper";
import { authedFetch } from "./authedFetch";
import { getTelematSettings } from "./settings";

/** The content key Telemat marks round video messages with (Telegram's video notes). */
export const CIRCLE_KEY = "org.interferolog.circle";

/**
 * The key and event type of a voice or video message's text (telemat-server docs/FORMAT.md): in the message itself when
 * it was forwarded, or an encrypted event referring to it in an encrypted room.
 */
export const TRANSCRIPT_KEY = "app.telemat.transcript";

/** Whether a video is a round video message. */
export function isCircleVideo(event: MatrixEvent): boolean {
    return event.getContent()[CIRCLE_KEY] === true;
}

/** An encrypted message's audio waits for the user to turn on server transcription. */
export const NEEDS_CONSENT = Symbol("needs consent");
export type TranscriptResult = string | null | typeof NEEDS_CONSENT;

const transcripts = new Map<string, Promise<TranscriptResult>>();
// The texts found so far, for forwarding a message with its text.
const known = new Map<string, string>();

/** The text of a voice or video message, when it's known: a forwarded copy takes it along. */
export function knownTranscript(eventId: string): string | undefined {
    return known.get(eventId);
}

/**
 * The transcript of a voice or round video message: the one it carries, the one the server made of an unencrypted
 * message, or the one someone shared in an encrypted room; else a new one, for which an encrypted message's audio only
 * goes to the server with the user's leave (server transcription, Settings).
 */
export function getTranscript(
    client: MatrixClient,
    event: MatrixEvent,
    mediaHelper: MediaEventHelper | undefined,
): Promise<TranscriptResult> {
    const eventId = event.getId();
    if (!eventId) return Promise.resolve(null);
    let transcript = transcripts.get(eventId);
    if (!transcript) {
        transcript = fetchTranscript(client, event, mediaHelper).catch(() => null);
        transcripts.set(eventId, transcript);
        void transcript.then((text) => {
            if (typeof text === "string") known.set(eventId, text);
            // A failure, or one waiting for consent, is tried again when the message is shown next time.
            else transcripts.delete(eventId);
        });
    }
    return transcript;
}

/** Forgets a result, e.g. once the user turned on server transcription. */
export function forgetTranscript(eventId: string): void {
    transcripts.delete(eventId);
}

async function fetchTranscript(
    client: MatrixClient,
    event: MatrixEvent,
    mediaHelper: MediaEventHelper | undefined,
): Promise<TranscriptResult> {
    const carried = textOf(event.getContent()[TRANSCRIPT_KEY] ?? {});
    if (carried) return carried;
    const eventId = event.getId()!;
    const roomId = event.getRoomId()!;
    const encrypted = event.isEncrypted();
    const base = client.getHomeserverUrl().replace(/\/$/, "");
    if (encrypted) {
        const shared = await sharedInRoom(client, roomId, eventId);
        if (shared) return shared;
        if (!getTelematSettings().server_transcription) return NEEDS_CONSENT;
    } else {
        const cached = await authedFetch(
            client,
            `${base}/_synapse/client/stt/transcript?event_id=${encodeURIComponent(eventId)}`,
        );
        if (cached.ok) return textOf(await cached.json());
    }
    if (!mediaHelper) return null;
    const blob = await mediaHelper.sourceBlob.value;
    const text = await transcribe(client, blob, encrypted ? undefined : eventId);
    if (text && encrypted) {
        // Shared encrypted, so the others in the room don't send the audio again.
        await client
            .sendEvent(
                roomId,
                TRANSCRIPT_KEY as never,
                {
                    "text": text,
                    "m.relates_to": { rel_type: RelationType.Reference, event_id: eventId },
                } as never,
            )
            .catch(() => undefined);
    }
    return text;
}

/**
 * Sends audio to the homeserver's speech-to-text. With an event ID (unencrypted messages only) the server keeps the
 * text for it.
 */
export async function transcribe(client: MatrixClient, blob: Blob, eventId?: string): Promise<string | null> {
    const base = client.getHomeserverUrl().replace(/\/$/, "");
    // Not in a header: the homeserver doesn't let browsers send one it doesn't know.
    const query = eventId ? `?event_id=${encodeURIComponent(eventId)}` : "";
    const response = await authedFetch(client, `${base}/_synapse/client/stt/transcribe${query}`, {
        method: "POST",
        headers: { "Content-Type": blob.type || "application/octet-stream" },
        body: blob,
    });
    if (!response.ok) throw new Error(`The server couldn't transcribe it (${response.status})`);
    return textOf(await response.json());
}

/** The text someone in the room shared for an encrypted message, decrypted here. */
async function sharedInRoom(client: MatrixClient, roomId: string, eventId: string): Promise<string | null> {
    const { events } = await client.relations(roomId, eventId, RelationType.Reference);
    for (const related of events) {
        await client.decryptEventIfNeeded(related);
        if (related.getType() === TRANSCRIPT_KEY) {
            const text = textOf(related.getContent());
            if (text) return text;
        }
    }
    return null;
}

function textOf(result: { text?: unknown }): string | null {
    return typeof result.text === "string" ? result.text.trim() || null : null;
}
