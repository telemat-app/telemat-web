/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { encodeMp3, messageFileName, originalExtension, videoExtension } from "./saveVoice";

function voice(content: object, sender?: string): MatrixEvent {
    const event = new MatrixEvent({
        type: "m.room.message",
        origin_server_ts: new Date(2026, 11, 28, 14, 3, 5).getTime(),
        content: { "msgtype": "m.audio", "body": "Voice message", "org.matrix.msc3245.voice": {}, ...content },
    });
    if (sender) event.sender = { rawDisplayName: sender } as MatrixEvent["sender"];
    return event;
}

describe("saveVoice", () => {
    it("tells the format a voice message came in", () => {
        expect(originalExtension(voice({ info: { mimetype: "audio/ogg; codecs=opus" } }))).toBe("ogg");
        expect(originalExtension(voice({ info: { mimetype: "audio/mp4" } }))).toBe("m4a");
        expect(originalExtension(voice({ info: { mimetype: "audio/mpeg" } }))).toBe("mp3");
        expect(originalExtension(voice({ body: "note.WAV" }))).toBe("wav");
        expect(originalExtension(voice({}))).toBe("ogg");
    });

    it("names the file by its sender and time", () => {
        expect(messageFileName("Voice", voice({}, 'Anna / "A"'), "mp3")).toBe(
            "Voice message Anna A 2026-12-28 14-03-05.mp3",
        );
        expect(messageFileName("Voice", voice({}), "ogg")).toBe("Voice message 2026-12-28 14-03-05.ogg");
    });

    it("names a video message's file by its format", () => {
        const name = (mimetype?: string): string => {
            const event = voice({ info: { mimetype } });
            return messageFileName("Video", event, videoExtension(event));
        };
        expect(name("video/mp4")).toBe("Video message 2026-12-28 14-03-05.mp4");
        expect(name("video/webm;codecs=vp9")).toBe("Video message 2026-12-28 14-03-05.webm");
        expect(name()).toBe("Video message 2026-12-28 14-03-05.mp4");
    });

    it.each([1, 2])("encodes %s channel(s) as MP3 of the right length", async (numberOfChannels) => {
        const sampleRate = 48000;
        const tone = Float32Array.from({ length: sampleRate * 7 }, (_, i) =>
            Math.sin((i * 440 * 2 * Math.PI) / sampleRate),
        );
        const blob = await encodeMp3({ numberOfChannels, sampleRate, getChannelData: () => tone });
        expect(blob.type).toBe("audio/mpeg");
        // 7 s at 96 kbit/s a channel, and up to a few frames of padding.
        const seconds = (blob.size * 8) / (96_000 * numberOfChannels);
        expect(seconds).toBeGreaterThan(6.9);
        expect(seconds).toBeLessThan(7.2);
    });
});
