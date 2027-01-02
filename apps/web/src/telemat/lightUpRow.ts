/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

/** Lights up the row of the chat list that has one of the chats, for a moment. */
export function lightUpRow(chats: Room[]): void {
    const line = chats
        .map(({ roomId }) => document.querySelector(`[data-telemat-room="${CSS.escape(roomId)}"]`))
        .find((element) => !!element);
    line?.closest("[role=option]")?.animate(
        [
            { boxShadow: "inset 0 0 0 2px var(--cpd-color-border-focused)" },
            { boxShadow: "inset 0 0 0 2px transparent" },
        ],
        { duration: 1600, easing: "ease-in" },
    );
}
