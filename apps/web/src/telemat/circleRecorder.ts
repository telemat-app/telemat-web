/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

/** The side of a recorded round video, as Telegram's own. */
export const CIRCLE_SIZE = 384;
/** The longest round video that Telegram and WhatsApp take. */
export const MAX_CIRCLE_MS = 60_000;

// MP4 first: messengers play it everywhere. Firefox only records WebM.
const TYPES = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp8,opus",
    "video/webm",
];

export function circleMimeType(isSupported: (type: string) => boolean): string | undefined {
    return TYPES.find(isSupported);
}

/** The largest square in the middle of a picture. */
export function centerSquare(width: number, height: number): { x: number; y: number; side: number } {
    const side = Math.min(width, height);
    return { x: (width - side) / 2, y: (height - side) / 2, side };
}

export function canRecordCircles(): boolean {
    return (
        !!navigator.mediaDevices?.getUserMedia &&
        typeof MediaRecorder !== "undefined" &&
        "captureStream" in HTMLCanvasElement.prototype
    );
}

export interface CircleRecording {
    file: File;
    durationMs: number;
}

/** The camera or the microphone couldn't be opened; `cause` is the browser's own error. */
export class DeviceError extends Error {
    public constructor(
        public readonly device: "camera" | "microphone",
        cause: unknown,
    ) {
        super(`Couldn't open the ${device}: ${cause}`, { cause });
        this.name = (cause as Error)?.name ?? "Error";
    }
}

/** What to tell the user when `open` failed. */
export function cameraError(e: unknown): string {
    const device = e instanceof DeviceError ? e.device : "camera";
    const name = (e as Error)?.name;
    switch (name) {
        case "NotAllowedError":
            return `Telemat may not use the ${device}. Allow it for this site in the browser, and for the browser in the phone's settings.`;
        case "NotFoundError":
            return `No ${device} found.`;
        case "NotReadableError":
            return `The ${device} is in use by another app.`;
        default:
            return `Couldn't open the ${device}${name ? ` (${name})` : ""}.`;
    }
}

/** Whether the browser may ask before it opens these; where it doesn't tell, it may. */
export async function mayAskFor(...devices: ("camera" | "microphone")[]): Promise<boolean> {
    try {
        const states = await Promise.all(
            devices.map((name) => navigator.permissions.query({ name: name as PermissionName })),
        );
        return states.some(({ state }) => state === "prompt");
    } catch {
        return true;
    }
}

type Facing = "user" | "environment";

/**
 * Opens the camera and the microphone. Where the browser refuses both at once, maybe without having asked, it's asked
 * for one after the other, so that the error is about the one that's really missing.
 */
export async function openBoth(video: MediaTrackConstraints): Promise<MediaStream> {
    try {
        return await navigator.mediaDevices.getUserMedia({ video, audio: true });
    } catch (e) {
        logger.warn("Telemat: no camera and microphone at once, trying one by one", e);
    }
    const open = async (device: "camera" | "microphone", constraints: MediaStreamConstraints): Promise<MediaStream> => {
        try {
            return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (e) {
            throw new DeviceError(device, e);
        }
    };
    const stream = await open("camera", { video });
    try {
        (await open("microphone", { audio: true })).getTracks().forEach((track) => stream.addTrack(track));
    } catch (e) {
        stream.getTracks().forEach((track) => track.stop());
        throw e;
    }
    return stream;
}

/** The camera cut to a square on a canvas, so that it can be switched while recording. */
export class CircleRecorder {
    private readonly canvas = document.createElement("canvas");
    private readonly video = document.createElement("video");
    private camera?: MediaStream;
    private microphone?: MediaStreamTrack;
    private recorder?: MediaRecorder;
    private startedAt = 0;
    private frame = 0;
    private closed = false;
    public facing: Facing = "user";

    public constructor() {
        this.canvas.width = this.canvas.height = CIRCLE_SIZE;
        // Firefox doesn't capture a canvas that has no context yet.
        this.canvas.getContext("2d");
        this.video.muted = true;
        this.video.playsInline = true;
    }

    /** Opens the camera and the microphone. The stream is the picture to show while recording. */
    public async open(): Promise<MediaStream> {
        await this.openCamera(true);
        this.draw();
        return this.canvas.captureStream(30);
    }

    public async switchCamera(): Promise<void> {
        const previous = this.facing;
        this.facing = previous === "user" ? "environment" : "user";
        // Phones only open one camera at a time.
        this.camera?.getVideoTracks().forEach((track) => track.stop());
        try {
            await this.openCamera(false);
        } catch (e) {
            this.facing = previous;
            await this.openCamera(false);
            throw e;
        }
    }

    private async openCamera(withMicrophone: boolean): Promise<void> {
        const video = { facingMode: this.facing, width: { ideal: 640 }, height: { ideal: 640 } };
        const stream = withMicrophone
            ? await openBoth(video)
            : await navigator.mediaDevices.getUserMedia({ video, audio: false });
        if (withMicrophone) this.microphone = stream.getAudioTracks()[0];
        this.camera = stream;
        // Closed while the browser was asking for leave.
        if (this.closed) return this.close();
        this.video.srcObject = new MediaStream(stream.getVideoTracks());
        await this.video.play();
    }

    private draw = (): void => {
        if (this.closed) return;
        const { videoWidth, videoHeight } = this.video;
        if (videoWidth && videoHeight) {
            const { x, y, side } = centerSquare(videoWidth, videoHeight);
            this.canvas.getContext("2d")!.drawImage(this.video, x, y, side, side, 0, 0, CIRCLE_SIZE, CIRCLE_SIZE);
        }
        this.frame = requestAnimationFrame(this.draw);
    };

    public get elapsedMs(): number {
        return this.startedAt ? Date.now() - this.startedAt : 0;
    }

    /** Records until `stop`; the promise is the finished video. */
    public start(): Promise<CircleRecording> {
        const mimeType = circleMimeType((type) => MediaRecorder.isTypeSupported(type));
        const tracks = this.canvas.captureStream(30).getVideoTracks();
        if (this.microphone) tracks.push(this.microphone);
        const recorder = new MediaRecorder(new MediaStream(tracks), {
            mimeType,
            videoBitsPerSecond: 1_000_000,
            audioBitsPerSecond: 64_000,
        });
        this.recorder = recorder;
        const chunks: Blob[] = [];
        return new Promise((resolve, reject) => {
            recorder.ondataavailable = (ev) => {
                if (ev.data.size) chunks.push(ev.data);
            };
            recorder.onerror = () => reject(new Error("Recording failed"));
            recorder.onstop = () => {
                const durationMs = Math.min(this.elapsedMs, MAX_CIRCLE_MS);
                const type = (recorder.mimeType || mimeType || "video/mp4").split(";")[0];
                const name = `video-message.${type === "video/webm" ? "webm" : "mp4"}`;
                resolve({ file: new File(chunks, name, { type }), durationMs });
            };
            recorder.start();
            this.startedAt = Date.now();
        });
    }

    public stop(): void {
        if (this.recorder?.state === "recording") this.recorder.stop();
    }

    /** Turns the camera and the microphone off. */
    public close(): void {
        this.closed = true;
        cancelAnimationFrame(this.frame);
        this.camera?.getTracks().forEach((track) => track.stop());
        this.microphone?.stop();
        this.video.srcObject = null;
    }
}
