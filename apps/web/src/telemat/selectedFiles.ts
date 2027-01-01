/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixEvent, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import { MediaEventHelper } from "../utils/MediaEventHelper";
import { isVoiceMessage } from "../utils/EventUtils";
import { messageFileName, originalExtension, videoExtension } from "./saveVoice";
import { snackbar } from "./snackbar";
import { isCircleVideo } from "./transcripts";

export const SELECTED_FILES_UPDATE_EVENT = "telemat.selected_files_update";

/** How many files can be chosen at once. */
export const MAX_SELECTED_FILES = 100;
/** What browsers let a page share in one go. */
const MAX_SHARED_FILES = 10;
const MAX_SHARED_BYTES = 50 * 1024 * 1024;

/** Whether a message is a file that can be chosen: a photo, a video, a sound or any other. */
export function isSelectableFile(event: MatrixEvent): boolean {
    if (event.status || event.isDecryptionFailure() || event.getType() === EventType.Sticker) return false;
    return MediaEventHelper.isEligible(event);
}

/** The files chosen in a chat, to share or download them together. */
class SelectedFiles extends TypedEventEmitter<
    typeof SELECTED_FILES_UPDATE_EVENT,
    { [SELECTED_FILES_UPDATE_EVENT]: () => void }
> {
    /** The chat files are being chosen in. */
    public roomId?: string;
    private readonly events = new Map<string, MatrixEvent>();

    public get count(): number {
        return this.events.size;
    }

    public has(event: MatrixEvent): boolean {
        return this.events.has(event.getId()!);
    }

    /** The chosen files, oldest first. */
    public inOrder(): MatrixEvent[] {
        return [...this.events.values()].sort((a, b) => a.getTs() - b.getTs());
    }

    /** Starts choosing, with these files chosen. */
    public start(events: MatrixEvent[]): void {
        this.events.clear();
        this.roomId = events[0].getRoomId();
        this.add(events);
    }

    /** Chooses the files too. */
    public add(events: MatrixEvent[]): void {
        for (const event of events) {
            if (this.has(event) || !isSelectableFile(event)) continue;
            if (this.count >= MAX_SELECTED_FILES) {
                snackbar.show({ text: `You can choose up to ${MAX_SELECTED_FILES} files at once` });
                break;
            }
            this.events.set(event.getId()!, event);
        }
        this.emit(SELECTED_FILES_UPDATE_EVENT);
    }

    public toggle(event: MatrixEvent): void {
        if (!this.events.delete(event.getId()!)) this.add([event]);
        else this.emit(SELECTED_FILES_UPDATE_EVENT);
    }

    public end(): void {
        if (!this.roomId) return;
        this.roomId = undefined;
        this.events.clear();
        this.emit(SELECTED_FILES_UPDATE_EVENT);
    }
}

export const selectedFiles = new SelectedFiles();

/** What a message's file is called; voice and video messages have no name of their own, or all the same. */
export function fileNameOf(event: MatrixEvent): string {
    if (isVoiceMessage(event)) return messageFileName("Voice", event, originalExtension(event));
    if (isCircleVideo(event)) return messageFileName("Video", event, videoExtension(event));
    return new MediaEventHelper(event).fileName;
}

/** The names for files in one folder: photos are often all called the same. */
export function uniqueNames(names: string[]): string[] {
    const used = new Set<string>();
    return names.map((original) => {
        const name = original.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").trim() || "file";
        const dot = name.lastIndexOf(".");
        const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
        let unique = name;
        for (let i = 1; used.has(unique.toLowerCase()); i++) unique = `${base} (${i})${extension}`;
        used.add(unique.toLowerCase());
        return unique;
    });
}

/** Whether this browser can hand files to other apps; on a computer, many can't. */
export function canShareFiles(): boolean {
    try {
        return !!navigator.canShare?.({ files: [new File(["."], "file.txt", { type: "text/plain" })] });
    } catch {
        return false;
    }
}

/** Whether another file still fits what's shared in one go. */
export function fitsShare(files: Pick<File, "size">[], next: Pick<File, "size">): boolean {
    const bytes = files.reduce((sum, { size }) => sum + size, next.size);
    return files.length === 0 || (files.length < MAX_SHARED_FILES && bytes <= MAX_SHARED_BYTES);
}

/** Downloads a message's file, decrypted if it was encrypted. */
export async function loadFile(event: MatrixEvent, name: string): Promise<File> {
    const helper = new MediaEventHelper(event);
    try {
        const blob = await helper.sourceBlob.value;
        // The type as the sender gave it: the blob's is made harmless for showing it in the page.
        const type = String(event.getContent().info?.mimetype ?? blob.type).split(";")[0];
        return new File([blob], name, { type });
    } finally {
        helper.destroy();
    }
}
