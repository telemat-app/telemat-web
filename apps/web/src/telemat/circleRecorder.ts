/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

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

type Facing = "user" | "environment";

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
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: this.facing, width: { ideal: 640 }, height: { ideal: 640 } },
            audio: withMicrophone,
        });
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
