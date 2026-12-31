/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent, MsgType, TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { sleep } from "matrix-js-sdk/src/utils";

import { getUserLanguage } from "../i18n/settings";
import { stripPlainReply } from "../utils/Reply";
import { askServerAssistant } from "./assistantConsent";
import { authedFetch } from "./authedFetch";
import { getTelematSettings } from "./settings";

export const TRANSLATIONS_UPDATE_EVENT = "telemat.translations_update";

/** A message's translation under it; `source` is the text it's of, so an edited message loses it. */
export interface Translation {
    source: string;
    state: "loading" | "done" | "error";
    text?: string;
}

export interface SummaryLine {
    sender: string;
    text: string;
}

/**
 * The homeserver's language model, which translates messages and sums up unread ones (telemat-server's assistant.py).
 * It's offered only where the server has it, and until the user turns it off in the settings.
 */
class Assistant extends TypedEventEmitter<
    typeof TRANSLATIONS_UPDATE_EVENT,
    { [TRANSLATIONS_UPDATE_EVENT]: () => void }
> {
    private client?: MatrixClient;
    private languages: string[] = [];
    private translations = new Map<string, Translation>();

    /** Finds out whether the homeserver has it. */
    public start(client: MatrixClient): void {
        this.client = client;
        this.languages = [];
        this.translations.clear();
        void this.findOut(client);
    }

    private async findOut(client: MatrixClient): Promise<void> {
        let response: Response | undefined;
        for (let wait = 2000; !response; wait = Math.min(wait * 2, 60_000)) {
            try {
                response = await authedFetch(client, url(client, "assistant"));
            } catch {
                // Offline.
                await sleep(wait);
            }
            if (this.client !== client) return;
        }
        try {
            const languages = response.ok ? (await response.json()).languages : undefined;
            if (Array.isArray(languages) && this.client === client) this.languages = languages;
        } catch {
            // Another homeserver, without this: nothing is offered.
        }
    }

    public get isOffered(): boolean {
        return this.languages.length > 0 && getTelematSettings().server_assistant !== false;
    }

    /** Whether the homeserver has it, also when the user turned it off. */
    public get isAvailable(): boolean {
        return this.languages.length > 0;
    }

    /** The languages it can write in, by their names. */
    public get languageNames(): [code: string, name: string][] {
        const names = new Intl.DisplayNames(["en"], { type: "language" });
        return this.languages
            .map((code): [string, string] => [code, names.of(code) ?? code])
            .sort(([, a], [, b]) => a.localeCompare(b));
    }

    /** What it writes in: the language picked in the settings, else the app's. */
    public get language(): string {
        const picked = getTelematSettings().assistant_language;
        if (picked && this.languages.includes(picked)) return picked;
        const app = getUserLanguage().toLowerCase().split(/[-_]/)[0];
        return this.languages.includes(app) ? app : "en";
    }

    /** Whether "Translate" makes sense for a message: a text with words, of someone else. */
    public canTranslate(event: MatrixEvent): boolean {
        if (!this.isOffered || event.getSender() === this.client?.getUserId()) return false;
        return /\p{L}{2}/u.test(translatableText(event).replace(/https?:\S+/g, ""));
    }

    public translationOf(event: MatrixEvent): Translation | undefined {
        const translation = this.translations.get(event.getId() ?? "");
        return translation?.source === translatableText(event) ? translation : undefined;
    }

    /** Translates a message, once the user agreed to it when it's encrypted. */
    public async translate(event: MatrixEvent): Promise<void> {
        const client = this.client;
        const id = event.getId();
        const source = translatableText(event);
        if (!client || !id || !(await mayUse(event.isEncrypted()))) return;
        const show = (translation: Translation): void => {
            this.translations.set(id, translation);
            this.emit(TRANSLATIONS_UPDATE_EVENT);
        };
        const loading: Translation = { source, state: "loading" };
        show(loading);
        let done: Translation;
        try {
            const { text } = await this.ask<{ text: string }>(client, "translate", { text: source, to: this.language });
            done = { source, state: "done", text };
        } catch (e) {
            logger.warn("Telemat: couldn't translate a message", e);
            done = { source, state: "error" };
        }
        // Unless it was hidden meanwhile.
        if (this.translations.get(id) === loading) show(done);
    }

    public hideTranslation(event: MatrixEvent): void {
        this.translations.delete(event.getId() ?? "");
        this.emit(TRANSLATIONS_UPDATE_EVENT);
    }

    /** Sums up messages, given oldest first; `count` says how many of the newest it had room for. */
    public summarize(messages: SummaryLine[], signal?: AbortSignal): Promise<{ text: string; count: number }> {
        return this.ask(this.client!, "summary", { messages, to: this.language }, signal);
    }

    /** Sums up what was said in a call: what it was about, what was decided, and who does what. */
    public summarizeCall(messages: SummaryLine[]): Promise<{ text: string }> {
        return this.ask(this.client!, "summary", { kind: "call", messages, to: this.language });
    }

    private async ask<T>(client: MatrixClient, what: string, body: object, signal?: AbortSignal): Promise<T> {
        const response = await authedFetch(client, url(client, what), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal,
        });
        if (!response.ok) throw new Error(`The server answered ${response.status}`);
        return response.json();
    }
}

function url(client: MatrixClient, what: string): string {
    return `${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/${what}`;
}

/** Whether texts may go to the server's language model: those of encrypted chats once the user agreed. */
export async function mayUse(encrypted: boolean): Promise<boolean> {
    return !encrypted || getTelematSettings().server_assistant === true || (await askServerAssistant());
}

const TEXT_TYPES: string[] = [MsgType.Text, MsgType.Notice, MsgType.Emote];

/** What a message says in words: its text or its caption; "" when it has none. */
export function translatableText(event: MatrixEvent): string {
    if (event.isRedacted() || event.isDecryptionFailure()) return "";
    const { msgtype, body, filename } = event.getContent();
    if (typeof body !== "string") return "";
    if (typeof msgtype === "string" && TEXT_TYPES.includes(msgtype)) return stripPlainReply(body).trim();
    return typeof filename === "string" && filename !== body ? body.trim() : "";
}

export const assistant = new Assistant();
