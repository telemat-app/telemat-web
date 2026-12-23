/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
// The record button's gestures, the same as in Telemat for Android.

/** How long the button is pressed until it records; let go earlier, it's a tap. */
export const HOLD_MS = 400;
/** How far to slide left to cancel, and up to lock, in pixels. */
export const CANCEL_DISTANCE = 120;
export const LOCK_DISTANCE = 100;
const MIN_RECORDING_MS = 1000;

/** What sliding the finger this far does to the recording; negative is left and up. */
export function holdOutcome(x: number, y: number): "cancel" | "lock" | undefined {
    if (x < -CANCEL_DISTANCE) return "cancel";
    if (y < -LOCK_DISTANCE) return "lock";
    return undefined;
}

/** Let go within the first second, or before it started: a tap that went on a bit too long, not a message. */
export function tooShort(startedAt: number | undefined, now: number): boolean {
    return !startedAt || now - startedAt < MIN_RECORDING_MS;
}
