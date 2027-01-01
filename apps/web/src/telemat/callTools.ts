/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { saveAs } from "file-saver";

import ContentMessages from "../ContentMessages";
import defaultDispatcher from "../dispatcher/dispatcher";
import Modal from "../Modal";
import QuestionDialog from "../components/views/dialogs/QuestionDialog";
import { type Call } from "../models/Call";
import { CallStore, CallStoreEvent } from "../stores/CallStore";
import DMRoomMap from "../utils/DMRoomMap";
import { assistant } from "./assistant";
import { callTranscription } from "./callTranscription";
import { isBridged } from "./origin";
import { withWebmDuration } from "./webmDuration";
import { getTelematSettings, setTelematSetting, type TelematSettings, TRANSCRIPTION_LANGUAGES } from "./settings";
import { snackbar } from "./snackbar";

/**
 * The app's half of the bar in calls (telemat-server's call-tap.js, which runs in Element Call's page): tells it how
 * the transcription and recordings are doing and how they're set up, and does what's asked for in it. Recordings are
 * made in the page, on this device, and arrive here piece by piece.
 */

/** Tells the chat about a recording: on a notice when it starts, and as a hidden event of this type when it ends. */
export const CALL_RECORDING_TYPE = "app.telemat.call.recording";

interface RecordingContent {
    state: "started" | "stopped";
    device_id: string;
}

interface CallRecording {
    roomId: string;
    mime: string;
    picture: boolean;
    to: "chat" | "device";
    startedAt: number;
    /** The pieces of each file: a long recording is several. */
    parts: Map<number, Blob[]>;
    durations: Map<number, number>;
    sent: Set<number>;
}

const DEFAULT_RECORDING = { picture: true, to: "chat" } as const;

let started = false;
let recording: CallRecording | undefined;
// Settings changed in the call and not saved yet, so the bar doesn't fall back to the old ones meanwhile.
let unsaved: Partial<TelematSettings> = {};
let saving: Promise<void> = Promise.resolve();

export function startCallTools(client: MatrixClient): void {
    if (started) return;
    started = true;
    window.addEventListener("message", (e) => {
        if (e.origin !== window.location.origin || typeof e.data?.telemat !== "string") return;
        if (!callFrames().some((frame) => frame.contentWindow === e.source)) return;
        onMessage(client, e.data);
    });
    // Element Call's page can load at any time.
    window.setInterval(() => tellCallPages(client), 1000);
    callTranscription.onChange = () => tellCallPages(client);
    CallStore.instance.on(CallStoreEvent.ConnectedCalls, () => {
        // For the limit of recordings' files.
        void ContentMessages.sharedInstance().getTooBigFiles([], client);
        const room = client.getRoom(connectedCall()?.roomId);
        // The app was closed while it recorded an earlier call: the others would be told it still does.
        const isMine = (r: { userId: string; device: string }): boolean =>
            r.userId === client.getUserId() && r.device === client.getDeviceId();
        if (room && !recording && openRecordings(room).some(isMine)) {
            void announce(client, room.roomId, "stopped");
        }
        // Its page is gone before it could say that the recording ended.
        if (recording && !connectedCall(recording.roomId)) window.setTimeout(() => finishRecording(client), 1500);
    });
}

function callFrames(): HTMLIFrameElement[] {
    return Array.from(document.querySelectorAll("iframe")).filter((f) => f.src.includes("/widgets/element-call/"));
}

function connectedCall(roomId?: string): Call | undefined {
    return [...CallStore.instance.connectedCalls].find((call) => !roomId || call.roomId === roomId);
}

function settings(): TelematSettings {
    return { ...getTelematSettings(), ...unsaved };
}

function save(changes: Partial<TelematSettings>): void {
    unsaved = { ...unsaved, ...changes };
    saving = saving.then(async () => {
        try {
            for (const key of Object.keys(changes) as (keyof TelematSettings)[]) {
                await setTelematSetting(key, changes[key]);
            }
        } catch (e) {
            logger.warn("Couldn't save the call's settings", e);
            tellCallPages(undefined, { telemat: "call-note", text: "Couldn't save the setting" });
        }
        for (const key of Object.keys(changes) as (keyof TelematSettings)[]) {
            if (unsaved[key] === changes[key]) delete unsaved[key];
        }
    });
}

function tellCallPages(client: MatrixClient | undefined, message?: object): void {
    const frames = callFrames();
    if (!frames.length) return;
    const data = message ?? callState(client!);
    for (const frame of frames) frame.contentWindow?.postMessage(data, window.location.origin);
}

function callState(client: MatrixClient): object {
    const now = settings();
    const call = connectedCall();
    const room = call && client.getRoom(call.roomId);
    return {
        telemat: "call-state",
        transcription: now.server_transcription === true,
        languages: now.transcription_languages ?? [],
        languageNames: TRANSCRIPTION_LANGUAGES,
        summary: assistant.isAvailable ? wantsSummary(now) : null,
        // Agreeing to translations isn't agreeing to this.
        summaryAsk: now.server_assistant !== true || now.call_summary === undefined,
        ...(room ? callTranscription.progress(room) : { lines: [], pending: 0, failed: false }),
        recording: { ...DEFAULT_RECORDING, ...now.call_recording, known: !!now.call_recording },
        recorders: room ? recorders(client, room, call) : [],
        maxUpload: ContentMessages.sharedInstance().getUploadLimit() ?? 50 * 1024 * 1024,
        canInvite: !!room && !isBridged(room) && room.canInvite(client.getSafeUserId()),
    };
}

/** Whether the user's calls are summed up: only once they turned it on, and for as long as the server may help. */
export function wantsSummary(now: TelematSettings = settings()): boolean {
    return now.server_assistant === true && now.call_summary === true;
}

/** The devices that said they record, and not yet that they stopped. */
function openRecordings(room: Room): { userId: string; device: string }[] {
    const going = new Map<string, { userId: string; device: string }>();
    for (const event of room.getLiveTimeline().getEvents()) {
        const content: RecordingContent | undefined =
            event.getType() === CALL_RECORDING_TYPE ? event.getContent() : event.getContent()[CALL_RECORDING_TYPE];
        const userId = event.getSender();
        if (!userId || typeof content?.device_id !== "string") continue;
        const key = `${userId} ${content.device_id}`;
        if (content.state === "started") going.set(key, { userId, device: content.device_id });
        else going.delete(key);
    }
    return [...going.values()];
}

/** Who else records the call, by name. */
function recorders(client: MatrixClient, room: Room, call: Call): string[] {
    const names = new Set<string>();
    for (const { userId, device } of openRecordings(room)) {
        const isThisDevice = userId === client.getUserId() && device === client.getDeviceId();
        // Left the call without saying so: the app was closed.
        const isInCall = [...call.participants].some(([member, ids]) => member.userId === userId && ids.has(device));
        if (isThisDevice || !isInCall) continue;
        names.add(room.getMember(userId)?.name ?? userId);
    }
    return [...names];
}

function onMessage(client: MatrixClient, data: { telemat: string } & Record<string, any>): void {
    const roomId = connectedCall()?.roomId ?? recording?.roomId;
    switch (data.telemat) {
        case "call-set":
            onSetting(data.key, data.value);
            break;
        case "call-recording":
            onRecording(client, roomId, data);
            break;
        case "call-screenshot":
            if (roomId) void onScreenshot(client, roomId, data.data, data.to);
            break;
        case "call-invite":
            if (roomId) void invite(client, roomId);
            break;
    }
}

function onSetting(key: string, value: any): void {
    switch (key) {
        case "server_transcription":
        case "server_assistant":
        case "call_summary":
            save({ [key]: value === true });
            break;
        case "call_recording":
            save({
                call_recording: { picture: value.picture !== false, to: value.to === "device" ? "device" : "chat" },
            });
            break;
        case "transcription_languages":
            if (Array.isArray(value)) save({ transcription_languages: value.map(String) });
            break;
    }
}

function onRecording(client: MatrixClient, roomId: string | undefined, data: Record<string, any>): void {
    if (data.event === "start") {
        if (!roomId) return;
        // Of a page that went away without ending it.
        finishRecording(client);
        recording = {
            roomId,
            mime: data.mime,
            picture: data.picture,
            to: data.to === "device" ? "device" : "chat",
            startedAt: Date.now(),
            parts: new Map(),
            durations: new Map(),
            sent: new Set(),
        };
        void announce(client, roomId, "started");
        return;
    }
    if (!recording) return;
    switch (data.event) {
        case "data": {
            const pieces = recording.parts.get(data.part) ?? [];
            // Blobs, which browsers keep on the disk when they're many.
            pieces.push(new Blob([data.data as ArrayBuffer]));
            recording.parts.set(data.part, pieces);
            break;
        }
        case "part":
            recording.durations.set(data.part, data.duration);
            void deliver(client, recording, data.part);
            break;
        case "stop":
            finishRecording(client);
            break;
        case "cancel":
            void announce(client, recording.roomId, "stopped");
            recording = undefined;
            break;
    }
}

function finishRecording(client: MatrixClient): void {
    const done = recording;
    if (!done) return;
    recording = undefined;
    void announce(client, done.roomId, "stopped");
    for (const part of done.parts.keys()) void deliver(client, done, part);
}

/** Sends a file of the recording to the chat, or saves it; a file the chat can't have is saved too, never lost. */
async function deliver(client: MatrixClient, done: CallRecording, part: number): Promise<void> {
    const pieces = done.parts.get(part);
    if (!pieces?.length || done.sent.has(part)) return;
    done.sent.add(part);
    const extension = done.mime.includes("mp4") ? (done.picture ? "mp4" : "m4a") : "webm";
    const suffix = part > 0 ? ` (${part + 1})` : "";
    const name = `Call recording ${fileTime(done.startedAt)}${suffix}.${extension}`;
    const duration = done.durations.get(part) ?? (done.parts.size === 1 ? Date.now() - done.startedAt : undefined);
    const recorded = new Blob(pieces, { type: done.mime });
    const file = new File([duration ? await withWebmDuration(recorded, duration) : recorded], name, {
        type: done.mime,
    });
    const limit = ContentMessages.sharedInstance().getUploadLimit();
    if (done.to === "device") {
        saveAs(file, name);
        snackbar.show({ text: "Call recording saved in your downloads" });
        return;
    }
    const saveInstead = (why: string): void => {
        saveAs(file, name);
        snackbar.show({ text: `${why}, so it's in your downloads`, ms: 10_000 });
    };
    if (limit && file.size > limit) {
        saveInstead("The recording is too big for the chat");
        return;
    }
    await ContentMessages.sharedInstance().sendContentToRoom(
        file,
        done.roomId,
        undefined,
        client,
        undefined,
        undefined,
        false,
        undefined,
        {
            onUploaded: () => {},
            // Browsers leave the length out of the files they record.
            finish: (content) => {
                if (duration) content.info = { ...content.info, duration: Math.round(duration) };
            },
            onFailed: (error) => saveInstead(error ? "Couldn't send the recording" : "The recording wasn't sent"),
        },
    );
}

async function announce(client: MatrixClient, roomId: string, state: RecordingContent["state"]): Promise<void> {
    const content: RecordingContent = { state, device_id: client.getDeviceId() ?? "" };
    try {
        if (state === "stopped") {
            await client.sendEvent(roomId, CALL_RECORDING_TYPE as never, content as never);
            return;
        }
        const name = client.getRoom(roomId)?.getMember(client.getSafeUserId())?.name ?? client.getSafeUserId();
        await client.sendEvent(
            roomId,
            "m.room.message" as never,
            {
                msgtype: "m.notice",
                body: `🔴 ${name} started recording the call`,
                [CALL_RECORDING_TYPE]: content,
            } as never,
        );
    } catch (e) {
        logger.warn("Couldn't tell the chat about the recording", e);
    }
}

async function onScreenshot(client: MatrixClient, roomId: string, data: ArrayBuffer, to: string): Promise<void> {
    const name = `Call ${fileTime(Date.now())}.jpg`;
    const file = new File([data], name, { type: "image/jpeg" });
    if (to === "device") {
        saveAs(file, name);
        return;
    }
    await ContentMessages.sharedInstance().sendContentToRoom(file, roomId, undefined, client, undefined);
}

async function invite(client: MatrixClient, roomId: string): Promise<void> {
    const other = DMRoomMap.shared().getUserIdForRoomId(roomId);
    if (other) {
        const name = client.getRoom(roomId)?.getMember(other)?.name ?? other;
        const { finished } = Modal.createDialog(QuestionDialog, {
            title: "Add people to this chat?",
            description: `This is your chat with ${name}. Whoever you invite joins the chat too, not only the call: they see what's written in it from then on, and may see earlier messages.`,
            button: "Choose people",
        });
        const [ok] = await finished;
        if (!ok) return;
    }
    defaultDispatcher.dispatch({ action: "view_invite", roomId });
}

/** "2026-12-31 14-05", which all systems take in a file's name. */
function fileTime(ts: number): string {
    const date = new Date(ts);
    const two = (n: number): string => String(n).padStart(2, "0");
    const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
    return `${day} ${two(date.getHours())}-${two(date.getMinutes())}`;
}
