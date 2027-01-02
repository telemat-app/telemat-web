/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

/** Browsers pretend that a mouse moved to where a finger was within this time after it. */
const PRETENDED_MOUSE_MS = 1000;

let touched: { target: EventTarget | null; at: number } | undefined;

document.addEventListener(
    "touchstart",
    ({ target }) => {
        touched = { target, at: performance.now() };
    },
    { capture: true, passive: true },
);

/**
 * Whether a mouse that seems to have come to an element is from a finger that touched something else, which went away:
 * Safari on iPhones moves it to what's under the finger once a tapped chat has opened, so a message of it. Where
 * there's only touch, nothing else can have brought it there.
 */
export function isMouseFromTouchElsewhere(element: Element): boolean {
    const isRecent = !!touched && performance.now() - touched.at < PRETENDED_MOUSE_MS;
    if (!isRecent) return !!window.matchMedia?.("(hover: none)").matches;
    return !(touched!.target instanceof Node && element.contains(touched!.target));
}
