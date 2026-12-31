/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

export const SNACKBAR_UPDATE_EVENT = "telemat.snackbar_update";

export interface Snack {
    text: string;
    /** What can be done about it, mostly "Undo". */
    action?: { label: string; onClick: () => void };
    /** How long it stays. */
    ms?: number;
}

const DEFAULT_MS = 5000;

/**
 * What was just done, in one line at the bottom, with a way back. The one place for it, so that undoing is always
 * found where it was the last time.
 */
class Snackbar extends TypedEventEmitter<typeof SNACKBAR_UPDATE_EVENT, { [SNACKBAR_UPDATE_EVENT]: () => void }> {
    public current?: Snack;
    private timer?: ReturnType<typeof setTimeout>;

    /** Shows it in place of the one before. */
    public show(snack: Snack): void {
        clearTimeout(this.timer);
        this.current = snack;
        this.timer = setTimeout(() => this.dismiss(snack), snack.ms ?? DEFAULT_MS);
        this.emit(SNACKBAR_UPDATE_EVENT);
    }

    /** Takes it away, if it's still the one shown. */
    public dismiss(snack: Snack): void {
        if (this.current !== snack) return;
        clearTimeout(this.timer);
        this.current = undefined;
        this.emit(SNACKBAR_UPDATE_EVENT);
    }

    /** Does something that's saved on the server, and says so with an undo, or that it failed. */
    public async run(work: Promise<unknown>, done: string, undo?: () => Promise<unknown>): Promise<void> {
        try {
            await work;
        } catch {
            this.show({ text: "Couldn't save it. Check your connection and try again." });
            return;
        }
        this.show({ text: done, action: undo && { label: "Undo", onClick: () => void this.run(undo(), "Undone") } });
    }
}

export const snackbar = new Snackbar();
