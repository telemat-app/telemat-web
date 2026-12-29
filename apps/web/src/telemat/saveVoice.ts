/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import mime from "mime";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { createAudioContext, decodeOgg } from "../audio/compat";
import { SAMPLE_RATE } from "../audio/VoiceRecording";
import ErrorDialog from "../components/views/dialogs/ErrorDialog";
import { _t } from "../languageHandler";
import Modal from "../Modal";
import { FileDownloader } from "../utils/FileDownloader";
import { MediaEventHelper } from "../utils/MediaEventHelper";

const MP3_KBPS_PER_CHANNEL = 96;
// How much is encoded at once: a whole number of MP3 frames (1152 samples), about 5 s of sound.
const CHUNK_SAMPLES = 1152 * 200;

const downloader = new FileDownloader();

/** The extension of a voice message's own file: "ogg", or what the messenger it came from uses. */
export function originalExtension(mxEvent: MatrixEvent): string {
    const content = mxEvent.getContent();
    const mimeType = String(content.info?.mimetype ?? "").split(";")[0];
    // "oga" and "mpga" for the mime package, which players know less.
    if (/ogg|opus/.test(mimeType)) return "ogg";
    if (/mpeg|mp3/.test(mimeType)) return "mp3";
    if (/mp4|m4a|aac/.test(mimeType)) return "m4a";
    const named = /\.([a-z0-9]{2,4})$/i.exec(content.filename ?? content.body ?? "")?.[1];
    return named?.toLowerCase() || mime.getExtension(mimeType) || "ogg";
}

/** The extension of a video message's file: "mp4" nearly always. */
export function videoExtension(mxEvent: MatrixEvent): string {
    const mimeType = String(mxEvent.getContent().info?.mimetype ?? "").split(";")[0];
    if (mimeType === "video/webm") return "webm";
    if (mimeType === "video/quicktime") return "mov";
    return "mp4";
}

/** "Voice message Anna 2026-12-28 14-30-05.mp3": most of these messages have no name of their own, or all the same. */
export function messageFileName(kind: "Voice" | "Video", mxEvent: MatrixEvent, extension: string): string {
    const date = mxEvent.getDate() ?? new Date();
    const two = (n: number): string => String(n).padStart(2, "0");
    const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join("-");
    const sender = (mxEvent.sender?.rawDisplayName ?? "")
        // Not allowed in file names on some systems.
        .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    return `${[`${kind} message`, sender, day, time].filter(Boolean).join(" ")}.${extension}`;
}

async function decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const context = createAudioContext({ sampleRate: SAMPLE_RATE });
    try {
        // Decoding detaches the buffer.
        const copy = data.slice(0);
        try {
            return await context.decodeAudioData(data);
        } catch (e) {
            logger.warn("Telemat: decoding a voice message as Ogg", e);
            return await context.decodeAudioData(await decodeOgg(copy));
        }
    } finally {
        void context.close();
    }
}

function toInt16(samples: Float32Array): Int16Array {
    return Int16Array.from(samples, (s) => Math.round(Math.max(-1, Math.min(1, s)) * 0x7fff));
}

/** The sound as MP3, made here: an encrypted message isn't sent anywhere for it. */
export async function encodeMp3(
    audio: Pick<AudioBuffer, "numberOfChannels" | "sampleRate" | "getChannelData">,
): Promise<Blob> {
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const channels = Array.from({ length: Math.min(audio.numberOfChannels, 2) }, (_, i) => audio.getChannelData(i));
    const encoder = new Mp3Encoder(channels.length, audio.sampleRate, MP3_KBPS_PER_CHANNEL * channels.length);
    const parts: BlobPart[] = [];
    for (let from = 0; from < channels[0].length; from += CHUNK_SAMPLES) {
        const [left, right] = channels.map((channel) => toInt16(channel.subarray(from, from + CHUNK_SAMPLES)));
        parts.push(new Uint8Array(encoder.encodeBuffer(left, right)));
        // Lets the page answer in between.
        await new Promise((resolve) => setTimeout(resolve));
    }
    parts.push(new Uint8Array(encoder.flush()));
    return new Blob(parts, { type: "audio/mpeg" });
}

/** Saves a voice message to the device, as MP3 or as it was sent. */
export async function saveVoiceMessage(mxEvent: MatrixEvent, format: "mp3" | "original"): Promise<void> {
    const extension = originalExtension(mxEvent);
    const converts = format === "mp3" && extension !== "mp3";
    await save(mxEvent, messageFileName("Voice", mxEvent, converts ? "mp3" : extension), async (source) =>
        converts ? encodeMp3(await decode(await source.arrayBuffer())) : source,
    );
}

/** Saves a round video message to the device, as it was sent. */
export async function saveVideoMessage(mxEvent: MatrixEvent): Promise<void> {
    await save(mxEvent, messageFileName("Video", mxEvent, videoExtension(mxEvent)), async (source) => source);
}

async function save(mxEvent: MatrixEvent, name: string, convert: (source: Blob) => Promise<Blob>): Promise<void> {
    const helper = new MediaEventHelper(mxEvent);
    try {
        await downloader.download({ blob: await convert(await helper.sourceBlob.value), name });
    } catch (e) {
        logger.error("Telemat: couldn't save a message", e);
        Modal.createDialog(ErrorDialog, {
            title: _t("timeline|download_failed"),
            description: `${_t("timeline|download_failed_description")}\n\n${String(e)}`,
        });
    } finally {
        helper.destroy();
    }
}
