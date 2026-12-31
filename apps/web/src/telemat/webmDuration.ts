/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/** Matroska's elements: https://www.matroska.org/technical/elements.html */
const INFO_ID = [0x15, 0x49, 0xa9, 0x66];
const DURATION_ID = [0x44, 0x89];
// The header is within this.
const HEAD_BYTES = 1024;

/**
 * Browsers leave the length out of the WebM files they record, as they write them while recording; players then show
 * none, and can't be moved along. Puts it in, or gives the file back as it was when it isn't as expected.
 */
export async function withWebmDuration(file: Blob, durationMs: number): Promise<Blob> {
    const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
    const patched = patchHead(head, durationMs);
    return patched ? new Blob([patched, file.slice(head.length)], { type: file.type }) : file;
}

/** The beginning of the file with the length in it. */
export function patchHead(head: Uint8Array, durationMs: number): Uint8Array<ArrayBuffer> | undefined {
    const info = indexOf(head, INFO_ID, 0, head.length);
    if (info < 0) return undefined;
    // The size of the Info element: as many bytes as the first one has zero bits in front, and one more.
    const at = info + INFO_ID.length;
    const length = Math.clz32(head[at]) - 23;
    if (length > 8 || at + length > head.length) return undefined;
    let size = head[at] & (0xff >> length);
    for (let i = 1; i < length; i++) size = size * 256 + head[at + i];
    const start = at + length;
    const end = start + size;
    if (end > head.length || indexOf(head, DURATION_ID, start, end) >= 0) return undefined;
    // In units of the file's timestamp scale, which browsers leave at a millisecond.
    const duration = new Uint8Array(11);
    duration.set([...DURATION_ID, 0x88]);
    new DataView(duration.buffer).setFloat64(3, durationMs);
    let left = size + duration.length;
    if (left >= 2 ** (7 * length) - 1) return undefined;
    const result = new Uint8Array(head.length + duration.length);
    result.set(head.subarray(0, end));
    result.set(duration, end);
    result.set(head.subarray(end), end + duration.length);
    for (let i = length - 1; i >= 0; i--) {
        result[at + i] = left % 256;
        left = Math.floor(left / 256);
    }
    result[at] |= 0x80 >> (length - 1);
    return result;
}

function indexOf(bytes: Uint8Array, wanted: number[], from: number, to: number): number {
    for (let i = from; i + wanted.length <= to; i++) if (wanted.every((b, j) => bytes[i + j] === b)) return i;
    return -1;
}
