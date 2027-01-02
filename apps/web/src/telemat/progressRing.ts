/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/** From this share of the radius on, the pointer is on the ring of a video message rather than on the video. */
const RING_FROM = 0.78;

/** Whether a point of a circle of this size is on its ring. */
export function isOnRing(x: number, y: number, size: number): boolean {
    return Math.hypot(x - size / 2, y - size / 2) >= (size / 2) * RING_FROM;
}

/**
 * How far in the video a point on the ring is, from 0 to 1, clockwise from the top. Dragged over the top, it stays at the
 * end, or the start, it was at, rather than jumping to the other. The same as Telemat for Android's ProgressRing.kt.
 */
export function ringProgress(x: number, y: number, size: number, previous: number): number {
    const turn = Math.atan2(x - size / 2, size / 2 - y) / (2 * Math.PI);
    const progress = turn < 0 ? turn + 1 : turn;
    if (progress - previous > 0.5) return 0;
    if (previous - progress > 0.5) return 1;
    return progress;
}
