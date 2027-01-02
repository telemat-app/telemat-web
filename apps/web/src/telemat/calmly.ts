/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/** Work that takes less than this doesn't get in anyone's way, in ms. */
const LIGHT_MS = 8;
const MAX_WAIT_MS = 5000;

/** Work that's done again and again, as what it's made from changes. */
export interface CalmWork {
    (): void;
    /** Does it at once if it's still to be done. */
    settle(): void;
    /** Forgets what's still to be done. */
    cancel(): void;
}

/**
 * Does `work` each time it's called for as long as it's quick, as in a small account. Once it's slow it's done less
 * often, for all the calls since then together, so that many changes in a row leave time for the user.
 *
 * @param share how much of the time slow work may take.
 */
export function calmly(work: () => void, share = 0.1): CalmWork {
    let timer: number | undefined;
    let nextAt = 0;

    const run = (): void => {
        window.clearTimeout(timer);
        timer = undefined;
        const start = performance.now();
        try {
            work();
        } finally {
            const end = performance.now();
            const took = end - start;
            nextAt = took > LIGHT_MS ? end + Math.min(took / share, MAX_WAIT_MS) : 0;
        }
    };

    return Object.assign(
        () => {
            if (timer !== undefined) return;
            const wait = nextAt - performance.now();
            if (wait <= 0) run();
            else timer = window.setTimeout(run, wait);
        },
        {
            settle: () => {
                if (timer !== undefined) run();
            },
            cancel: () => {
                window.clearTimeout(timer);
                timer = undefined;
            },
        },
    );
}
