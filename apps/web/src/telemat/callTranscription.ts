/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { CallStore, CallStoreEvent } from "../stores/CallStore";
import { type Call, CallEvent } from "../models/Call";
import { getTelematSettings } from "./settings";
import { transcribe } from "./transcripts";

/**
 * Call transcripts (telemat-server docs/FORMAT.md). Each Telemat app transcribes only its own user's voice, with their
 * leave (server transcription): Element Call's page hands it the user's utterances (call-tap.js, in
 * widgets/element-call), which go to the homeserver's speech-to-text; the texts are shared in the room as encrypted,
 * hidden `app.telemat.call.transcript` events. Once the call is over, the last one to leave posts the whole
 * conversation, everyone's parts in order, as a message.
 */

/** Hidden events with a participant's parts: `{segments: [{start, end, text}]}`, times in ms. */
export const CALL_TRANSCRIPT_TYPE = "app.telemat.call.transcript";
/** The key of the message with a whole call's transcript: `{from, to}`. */
export const CALL_TRANSCRIPT_OF_KEY = "app.telemat.call.transcript_of";

interface Segment {
    start: number;
    end: number;
    text: string;
}

const FLUSH_MS = 60_000;
// How long a call can still be going on after the user left, for the last one to leave to post the transcript.
const WATCH_MS = 15 * 60_000;
// Parts of calls before this aren't part of the next one's transcript.
const MAX_CALL_MS = 12 * 3600_000;
// Room for the formatting, under the 64 KB limit of an event.
const MAX_MESSAGE_CHARS = 30_000;

let started = false;
const pending = new Map<string, Segment[]>();
// Transcriptions in order, one at a time.
let queue: Promise<void> = Promise.resolve();
const connected = new Set<string>();

export function startCallTranscription(client: MatrixClient): void {
    if (started) return;
    started = true;
    window.addEventListener("message", (e) => {
        if (e.origin !== window.location.origin || e.data?.telemat !== "call-audio") return;
        onAudio(client, e.data.wav as ArrayBuffer, e.data.start as number, e.data.end as number);
    });
    CallStore.instance.on(CallStoreEvent.ConnectedCalls, () => onConnectedCalls(client));
    // Element Call's page waits to hear whether to listen at all; it can load at any time.
    window.setInterval(tellCallPages, 2000);
    window.setInterval(() => {
        for (const roomId of pending.keys()) void flush(client, roomId);
    }, FLUSH_MS);
}

function tellCallPages(): void {
    const enabled = getTelematSettings().server_transcription === true;
    for (const frame of Array.from(document.querySelectorAll("iframe"))) {
        if (!frame.src.includes("/widgets/element-call/")) continue;
        frame.contentWindow?.postMessage({ telemat: "call-transcription", enabled }, window.location.origin);
    }
}

function onAudio(client: MatrixClient, wav: ArrayBuffer, start: number, end: number): void {
    // Only while in a call (not its lobby), and only with the user's leave.
    const call = [...CallStore.instance.connectedCalls][0];
    if (!call || getTelematSettings().server_transcription !== true) return;
    const roomId = call.roomId;
    queue = queue.then(async () => {
        try {
            const text = await transcribe(client, new Blob([wav], { type: "audio/wav" }));
            if (!text) return;
            const segments = pending.get(roomId) ?? [];
            segments.push({ start, end, text });
            pending.set(roomId, segments);
        } catch (e) {
            logger.warn("Couldn't transcribe a part of the call", e);
        }
    });
}

async function flush(client: MatrixClient, roomId: string): Promise<void> {
    const segments = pending.get(roomId);
    if (!segments?.length) return;
    pending.delete(roomId);
    try {
        await client.sendEvent(roomId, CALL_TRANSCRIPT_TYPE as never, { segments } as never);
    } catch (e) {
        logger.warn("Couldn't share the call transcript", e);
        pending.set(roomId, [...segments, ...(pending.get(roomId) ?? [])]);
    }
}

function onConnectedCalls(client: MatrixClient): void {
    const now = new Set([...CallStore.instance.connectedCalls].map((call) => call.roomId));
    for (const roomId of now) connected.add(roomId);
    for (const roomId of connected) {
        if (now.has(roomId)) continue;
        connected.delete(roomId);
        void onLeft(client, roomId, Date.now());
    }
}

/** After leaving a call: the parts still being transcribed are shared, then the last one to leave posts it all. */
async function onLeft(client: MatrixClient, roomId: string, leftAt: number): Promise<void> {
    await queue;
    await flush(client, roomId);
    const call = CallStore.instance.getCall(roomId);
    if (!call || call.participants.size === 0) {
        // Others' last parts may still be on their way.
        await sleep(5000);
    } else {
        if (!(await ended(call))) return;
        // Not all at once, if several saw the call end.
        await sleep(2000 + Math.random() * 4000);
    }
    await postTranscript(client, roomId, leftAt);
}

function ended(call: Call): Promise<boolean> {
    return new Promise((resolve) => {
        const done = (result: boolean): void => {
            call.off(CallEvent.Participants, onParticipants);
            call.off(CallEvent.Destroy, onDestroy);
            window.clearTimeout(timer);
            resolve(result);
        };
        const onParticipants = (participants: Map<unknown, unknown>): void => {
            if (participants.size === 0) done(true);
        };
        const onDestroy = (): void => done(true);
        call.on(CallEvent.Participants, onParticipants);
        call.on(CallEvent.Destroy, onDestroy);
        const timer = window.setTimeout(() => done(false), WATCH_MS);
    });
}

async function postTranscript(client: MatrixClient, roomId: string, leftAt: number): Promise<void> {
    const room = client.getRoom(roomId);
    if (!room) return;
    const events = room.getLiveTimeline().getEvents();
    const lastPosted = [...events].reverse().find((e) => e.getContent()[CALL_TRANSCRIPT_OF_KEY]);
    // Someone else posted it already.
    if (lastPosted && lastPosted.getTs() > leftAt - 60_000) return;
    const since = Math.max(lastPosted?.getTs() ?? 0, leftAt - MAX_CALL_MS);
    const parts = events.filter((e) => e.getType() === CALL_TRANSCRIPT_TYPE && e.getTs() > since);
    const lines = parts
        .flatMap((e) =>
            segmentsOf(e).map((s) => ({ ...s, name: room.getMember(e.getSender()!)?.name ?? e.getSender()! })),
        )
        .sort((a, b) => a.start - b.start);
    if (!lines.length) return;

    const from = lines[0].start;
    const to = lines[lines.length - 1].end;
    const time = (ts: number): string => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const title = `📝 Call transcript, ${new Date(from).toLocaleDateString()} ${time(from)}–${time(to)}`;
    const texts = lines.map((l) => `[${time(l.start)}] ${l.name}: ${l.text}`);
    const chunks: string[][] = [[]];
    let size = 0;
    for (const text of texts) {
        if (size + text.length > MAX_MESSAGE_CHARS && chunks[chunks.length - 1].length) {
            chunks.push([]);
            size = 0;
        }
        chunks[chunks.length - 1].push(text);
        size += text.length + 1;
    }
    for (const [i, chunk] of chunks.entries()) {
        const heading = chunks.length > 1 ? `${title} (${i + 1}/${chunks.length})` : title;
        await client.sendEvent(
            roomId,
            "m.room.message" as never,
            {
                msgtype: "m.text",
                body: `${heading}\n\n${chunk.join("\n")}`,
                format: "org.matrix.custom.html",
                formatted_body: `<b>${escape(heading)}</b><br><br>${chunk.map(escape).join("<br>")}`,
                [CALL_TRANSCRIPT_OF_KEY]: { from, to },
            } as never,
        );
    }
}

function segmentsOf(event: MatrixEvent): Segment[] {
    const segments = event.getContent().segments;
    if (!Array.isArray(segments)) return [];
    return segments.filter(
        (s): s is Segment => typeof s?.text === "string" && typeof s.start === "number" && typeof s.end === "number",
    );
}

function escape(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}
