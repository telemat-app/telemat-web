/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

export const PERSON_CHOOSER_UPDATE_EVENT = "telemat.person_chooser_update";

type ChooserEventHandlerMap = { [PERSON_CHOOSER_UPDATE_EVENT]: () => void };

/** What's asked: which of the chats with a person to open, next to what was tapped. */
interface Question {
    chats: Room[];
    anchor: DOMRect;
}

class PersonChooser extends TypedEventEmitter<typeof PERSON_CHOOSER_UPDATE_EVENT, ChooserEventHandlerMap> {
    public question?: Question;

    public ask(question: Question | undefined): void {
        this.question = question;
        this.emit(PERSON_CHOOSER_UPDATE_EVENT);
    }
}

export const personChooser = new PersonChooser();

/** Asks which of the chats with a person to open, at what was tapped: an element, or a chat's row in the list. */
export function showPersonChooser(at: Element | string, chats: Room[]): void {
    const element =
        typeof at === "string" ? document.querySelector(`[data-telemat-room="${CSS.escape(at)}"]`) : at;
    const rect = element?.getBoundingClientRect() ?? new DOMRect(0, window.innerHeight / 3, 0, 0);
    // Clear of the edge of a phone's screen, which a row reaches.
    const anchor = new DOMRect(Math.max(rect.x, 8), rect.y, rect.width, rect.height);
    personChooser.ask({ chats, anchor });
}
