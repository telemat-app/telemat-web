/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";

// Where the composer keeps a room's draft (SendMessageComposer's EDITOR_STATE_STORAGE_PREFIX).
const EDITOR_STATE_PREFIX = "mx_cider_state_";
const TIMES_KEY = "telemat_draft_times";

export const DRAFTS_UPDATE_EVENT = "telemat.drafts";

/**
 * The chats with an unsent message, for the chat list: like Telegram's, they're sorted by when it was written, and show
 * it instead of the last message. It counts once the chat is left, so the list doesn't move while one types.
 */
class Drafts extends TypedEventEmitter<
    typeof DRAFTS_UPDATE_EVENT,
    { [DRAFTS_UPDATE_EVENT]: (roomId: string) => void }
> {
    private times?: Record<string, number>;
    private texts = new Map<string, string | undefined>();

    /** What's written in a chat and not sent, in one line. */
    public textOf(roomId: string): string | undefined {
        // Only of those known to have one, as the list asks for every chat.
        if (!this.timeOf(roomId)) return undefined;
        if (!this.texts.has(roomId)) this.texts.set(roomId, this.read(roomId));
        return this.texts.get(roomId);
    }

    /** When it was written, or 0 without one. */
    public timeOf(roomId: string): number {
        return this.load()[roomId] ?? 0;
    }

    /** The draft of a chat was kept or cleared. */
    public settle(roomId: string, at = Date.now()): void {
        const text = this.read(roomId);
        const times = this.load();
        const isSame = text === this.textOf(roomId);
        this.texts.set(roomId, text);
        if (isSame) return;
        if (text) times[roomId] = at;
        else delete times[roomId];
        try {
            localStorage.setItem(TIMES_KEY, JSON.stringify(times));
        } catch {
            // Then they count until the app is closed.
        }
        this.emit(DRAFTS_UPDATE_EVENT, roomId);
    }

    private load(): Record<string, number> {
        if (!this.times) {
            try {
                this.times = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "{}") as Record<string, number>;
            } catch {
                this.times = {};
            }
        }
        return this.times;
    }

    private read(roomId: string): string | undefined {
        try {
            const { parts } = JSON.parse(localStorage.getItem(EDITOR_STATE_PREFIX + roomId) ?? "{}");
            const text = (parts as { text?: string }[] | undefined)?.map((part) => part.text ?? "").join("");
            return text?.replace(/\s+/g, " ").trim() || undefined;
        } catch {
            return undefined;
        }
    }
}

export const drafts = new Drafts();
