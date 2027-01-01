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

/** Asks which of the chats with a person to open, at what was tapped. */
export function showPersonChooser(at: Element, chats: Room[]): void {
    const rect = at.getBoundingClientRect();
    // Clear of the edge of a phone's screen.
    const anchor = new DOMRect(Math.max(rect.x, 8), rect.y, rect.width, rect.height);
    personChooser.ask({ chats, anchor });
}
