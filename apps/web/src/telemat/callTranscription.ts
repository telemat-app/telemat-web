/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { CallStore, CallStoreEvent } from "../stores/CallStore";
import { type Call, CallEvent } from "../models/Call";
import { assistant } from "./assistant";
import { startCallTools, wantsSummary } from "./callTools";
import { CALL_TRANSCRIPT_OF_KEY } from "./callTranscript";
import { getTelematSettings } from "./settings";
import { transcribe } from "./transcripts";

/**
 * Call transcripts (telemat-server docs/FORMAT.md). Each Telemat app transcribes only its own user's voice, with their
 * leave (server transcription): Element Call's page hands it the user's utterances (call-tap.js, in
 * widgets/element-call), which go to the homeserver's speech-to-text; the texts are shared in the room as encrypted,
 * hidden `app.telemat.call.transcript` events. Once the call is over, the last one to leave posts the whole
 * conversation, everyone's parts in order, as a message, with a summary if they want one.
 */

/** Hidden events with a participant's parts: `{segments: [{start, end, text}], summary?}`, times in ms; summary: they want one. */
export const CALL_TRANSCRIPT_TYPE = "app.telemat.call.transcript";

interface Segment {
    start: number;
    end: number;
    text: string;
}

/** Something said in a call. */
export interface CallLine extends Segment {
    name: string;
}

// Soon enough for the others to read along.
const FLUSH_MS = 20_000;
const RETRY_MS = 3000;
// The most lines shown in the call.
const MAX_SHOWN_LINES = 200;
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
let transcribing = 0;
let failed = false;
const connected = new Set<string>();

/** How the transcription is going, for the bar in the call. */
export const callTranscription = {
    onChange: (): void => {},
    progress(room: Room): { lines: CallLine[]; pending: number; failed: boolean } {
        const mine = room.client.getSafeUserId();
        const name = room.getMember(mine)?.name ?? mine;
        const lines = [
            ...sharedLines(room, Math.max(lastPosted(room)?.getTs() ?? 0, Date.now() - MAX_CALL_MS)),
            ...(pending.get(room.roomId) ?? []).map((s) => ({ ...s, name })),
        ].sort((a, b) => a.start - b.start);
        return { lines: lines.slice(-MAX_SHOWN_LINES), pending: transcribing, failed };
    },
};

export function startCallTranscription(client: MatrixClient): void {
    if (started) return;
    started = true;
    window.addEventListener("message", (e) => {
        if (e.origin !== window.location.origin || e.data?.telemat !== "call-audio") return;
        onAudio(client, e.data.wav as ArrayBuffer, e.data.start as number, e.data.end as number);
    });
    CallStore.instance.on(CallStoreEvent.ConnectedCalls, () => onConnectedCalls(client));
    startCallTools(client);
    window.setInterval(() => {
        for (const roomId of pending.keys()) void flush(client, roomId);
    }, FLUSH_MS);
}

function onAudio(client: MatrixClient, wav: ArrayBuffer, start: number, end: number): void {
    // Only while in a call (not its lobby), and only with the user's leave.
    const call = [...CallStore.instance.connectedCalls][0];
    if (!call || getTelematSettings().server_transcription !== true) return;
    const roomId = call.roomId;
    const audio = new Blob([wav], { type: "audio/wav" });
    transcribing++;
    callTranscription.onChange();
    queue = queue.then(async () => {
        try {
            const text = await transcribe(client, audio).catch(async () => {
                await sleep(RETRY_MS);
                return transcribe(client, audio);
            });
            failed = false;
            if (!text) return;
            const segments = pending.get(roomId) ?? [];
            segments.push({ start, end, text });
            pending.set(roomId, segments);
        } catch (e) {
            logger.warn("Couldn't transcribe a part of the call", e);
            failed = true;
        } finally {
            transcribing--;
            callTranscription.onChange();
        }
    });
}

async function flush(client: MatrixClient, roomId: string): Promise<void> {
    const segments = pending.get(roomId);
    if (!segments?.length) return;
    pending.delete(roomId);
    try {
        await client.sendEvent(
            roomId,
            CALL_TRANSCRIPT_TYPE as never,
            {
                segments,
                ...(wantsSummary() && { summary: true }),
            } as never,
        );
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
    void sumUpLater(client, roomId, leftAt);
    const call = CallStore.instance.getCall(roomId);
    if (!call || call.participants.size === 0) {
        // Others' last parts may still be on their way.
        await sleep(5000);
    } else {
        if (!(await ended(call))) return;
        // The last one to leave posts it, and may sum it up first; only if they don't, one of those who left before.
        await sleep(30_000 + Math.random() * 10_000);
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

/** The message with the last call's transcript. */
function lastPosted(room: Room): MatrixEvent | undefined {
    return [...room.getLiveTimeline().getEvents()].reverse().find((e) => e.getContent()[CALL_TRANSCRIPT_OF_KEY]);
}

/** What everyone said since then, as far as it was shared, in order. */
function sharedLines(room: Room, since: number): CallLine[] {
    return room
        .getLiveTimeline()
        .getEvents()
        .filter((e) => e.getType() === CALL_TRANSCRIPT_TYPE && e.getTs() > since)
        .flatMap((e) =>
            segmentsOf(e).map((s) => ({ ...s, name: room.getMember(e.getSender()!)?.name ?? e.getSender()! })),
        )
        .sort((a, b) => a.start - b.start);
}

/** The call in a few lines; undefined when the user doesn't want that or the server can't. */
async function summaryOf(lines: CallLine[]): Promise<string | undefined> {
    if (!assistant.isAvailable || !wantsSummary()) return undefined;
    try {
        return (await assistant.summarizeCall(lines.map((l) => ({ sender: l.name, text: l.text })))).text;
    } catch (e) {
        logger.warn("Couldn't sum up the call", e);
        return undefined;
    }
}

async function postTranscript(client: MatrixClient, roomId: string, leftAt: number): Promise<void> {
    const room = client.getRoom(roomId);
    if (!room) return;
    const last = lastPosted(room);
    // Someone else posted it already.
    if (last && last.getTs() > leftAt - 60_000) return;
    const lines = sharedLines(room, Math.max(last?.getTs() ?? 0, leftAt - MAX_CALL_MS));
    if (!lines.length) return;
    const summary = await summaryOf(lines);
    // Or while it was summed up.
    if (lastPosted(room) !== last) return;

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
        const first = i === 0 ? summary : undefined;
        const heading = chunks.length > 1 ? `${title} (${i + 1}/${chunks.length})` : title;
        await client.sendEvent(
            roomId,
            "m.room.message" as never,
            {
                msgtype: "m.text",
                body: [heading, first, chunk.join("\n")].filter(Boolean).join("\n\n"),
                format: "org.matrix.custom.html",
                formatted_body: [`<b>${escape(heading)}</b>`, first && html(first), chunk.map(escape).join("<br>")]
                    .filter(Boolean)
                    .join("<br><br>"),
                [CALL_TRANSCRIPT_OF_KEY]: { from, to, ...(first && { summary: first }) },
            } as never,
        );
    }
}

/**
 * The user wants a summary, but the one who posted the transcript doesn't use them: then it follows as a reply, from
 * the first one of those who want it.
 */
async function sumUpLater(client: MatrixClient, roomId: string, leftAt: number): Promise<void> {
    const room = client.getRoom(roomId);
    if (!room || !wantsSummary()) return;
    const mine = client.getSafeUserId();
    const before = lastPosted(room)?.getTs() ?? 0;
    const since = Math.max(before, leftAt - MAX_CALL_MS);
    let posted: MatrixEvent | undefined;
    while (!posted) {
        if (Date.now() - leftAt > WATCH_MS) return;
        await sleep(5000);
        posted = room
            .getLiveTimeline()
            .getEvents()
            .find((e) => e.getTs() > since && e.getContent()[CALL_TRANSCRIPT_OF_KEY]);
    }
    const id = posted.getId();
    if (posted.getSender() === mine || posted.getContent()[CALL_TRANSCRIPT_OF_KEY].summary) return;
    const wanting = room
        .getLiveTimeline()
        .getEvents()
        .filter((e) => e.getType() === CALL_TRANSCRIPT_TYPE && e.getTs() > since && e.getContent().summary === true)
        .map((e) => e.getSender()!);
    if (wanting.some((userId) => userId < mine)) return;
    const summary = await summaryOf(sharedLines(room, since));
    if (!summary) return;
    const heading = "📝 Summary of the call";
    await client.sendEvent(
        roomId,
        "m.room.message" as never,
        {
            "msgtype": "m.text",
            "body": `${heading}\n\n${summary}`,
            "format": "org.matrix.custom.html",
            "formatted_body": `<b>${heading}</b><br><br>${html(summary)}`,
            "m.relates_to": { "m.in_reply_to": { event_id: id } },
        } as never,
    );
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

function html(text: string): string {
    return escape(text).replace(/\n/g, "<br>");
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}
