/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    Direction,
    EventType,
    type IContent,
    type IEvent,
    type MatrixClient,
    MatrixEvent,
    Method,
    RelationType,
    type Room,
    RoomMember,
} from "matrix-js-sdk/src/matrix";

import { authedFetch } from "./authedFetch";

/**
 * Search in one chat like Telegram's: by category, words, and from a date back. The homeserver does it
 * (chat_search.py in telemat-server); what it can't read, encrypted chats, or where it's another server, is read here
 * page by page and sorted by the same rules.
 */

export type SearchKind = "text" | "media" | "video" | "file" | "link" | "voice" | "music";

export interface SearchParams {
    kind: SearchKind;
    /** Words a message has to have, all of them, in any order and as any part of a word. */
    query?: string;
    /** Only messages sent before this time, in ms. */
    before?: number;
}

export interface SearchPage {
    events: MatrixEvent[];
    /** Whether there may be older ones. */
    more: boolean;
}

export interface FoundLink {
    url: string;
    title?: string;
    description?: string;
    /** The mxc of the page's picture. */
    image?: string;
}

const PAGE_SIZE = 60;
/** How many messages are read here for one page of results, at most, where the homeserver doesn't search. */
const SCAN_PAGES = 10;
const SCAN_PAGE_SIZE = 100;

const GALLERY_TYPES = ["dm.filament.gallery", "m.gallery"];
const LINK = /(?:https?:\/\/|\bwww\.)[^\s<>"']+/gi;
const HREF = /<a\s[^>]*href=["'](https?:\/\/[^"']+)/gi;
// Mentions of people and chats, not links someone sent.
const MENTION = /^https?:\/\/matrix\.to\/#\//i;

/** The message's text, without the quote older clients put before a reply. */
export function messageText(content: IContent): string {
    const body = typeof content.body === "string" ? content.body : "";
    if (!body.startsWith("> ") || !content["m.relates_to"]?.["m.in_reply_to"]) return body;
    const lines = body.split("\n");
    while (lines[0]?.startsWith("> ")) lines.shift();
    return lines.join("\n").replace(/^\n+/, "");
}

/** The links of a message, with the page's title and picture where its sender attached a preview. */
export function linksOf(content: IContent): FoundLink[] {
    const html = typeof content.formatted_body === "string" ? content.formatted_body : "";
    const urls = [
        // A sentence's or bracket's end isn't part of the link before it.
        ...(messageText(content).match(LINK) ?? []).map((url) => url.replace(/[.,;:!?)\]}*_]+$/, "")),
        ...[...html.replace(/<mx-reply>.*?<\/mx-reply>/gs, "").matchAll(HREF)].map((match) =>
            match[1].replace(/&amp;/g, "&"),
        ),
    ];
    const previews = Array.isArray(content["com.beeper.linkpreviews"]) ? content["com.beeper.linkpreviews"] : [];
    const links = new Map<string, FoundLink>();
    for (const found of urls) {
        if (MENTION.test(found)) continue;
        const url = /^www\./i.test(found) ? `https://${found}` : found;
        // The same address in the text and as its link, which may end with a slash more.
        const key = url.replace(/\/$/, "");
        if (links.has(key)) continue;
        const preview = previews.find((p) => p?.matched_url === found || p?.["og:url"] === url);
        links.set(key, {
            url,
            title: preview?.["og:title"],
            description: preview?.["og:description"],
            image: preview?.["og:image"],
        });
    }
    return [...links.values()];
}

/** The categories of a message, or of one item of a gallery, by its attachment. */
function attachmentKinds(content: IContent): SearchKind[] {
    const info = content.info ?? {};
    switch (content.msgtype ?? content.itemtype) {
        case "m.image":
            return ["media"];
        case "m.video":
            if (content["org.interferolog.circle"] === true || info["fi.mau.telegram.round_message"] === true) {
                return ["voice"];
            }
            return isGif(content) ? ["media"] : ["media", "video"];
        case "m.audio":
            return content["org.matrix.msc3245.voice"] || content["org.matrix.msc3245.voice.v2"] || content["m.voice"]
                ? ["voice"]
                : ["music"];
        case "m.file":
            return ["file"];
    }
    return [];
}

/** Whether a video is a GIF: played in a loop, without sound. */
export function isGif(content: IContent): boolean {
    return !!(content.info?.["fi.mau.gif"] || content.info?.["fi.mau.loop"] || content["fi.mau.gif"]);
}

function galleryItems(content: IContent): IContent[] | undefined {
    if (!GALLERY_TYPES.includes(content.msgtype ?? "")) return undefined;
    return Array.isArray(content.itemtypes) ? content.itemtypes.filter((item) => item && typeof item === "object") : [];
}

/** What's in an album, each as the content of a message of its own, for the bridges, which don't take albums. */
export function splitGallery(content: IContent): IContent[] | undefined {
    return galleryItems(content)?.map(({ itemtype, ...item }) => ({
        ...item,
        msgtype: itemtype,
        body: item.body ?? item.filename,
    }));
}

/** Whether a message is in a category and has all the words. */
export function matchesSearch(content: IContent, { kind, query }: SearchParams): boolean {
    if (typeof content.msgtype !== "string") return false;
    const items = galleryItems(content);
    if (kind === "link") {
        if (!linksOf(content).length) return false;
    } else if (kind !== "text") {
        if (!(items ?? [content]).some((item) => attachmentKinds(item).includes(kind))) return false;
    }
    const words = searchWords(query);
    if (!words.length) return true;
    const text = [
        messageText(content),
        content.filename,
        ...(items ?? []).flatMap((item) => [item.body, item.filename]),
        ...linksOf(content).map((link) => link.url),
    ]
        .join("\n")
        .toLowerCase();
    return words.every((word) => text.includes(word));
}

export function searchWords(query = ""): string[] {
    return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * The attachments of a category that a message has, each as a message of its own: a gallery has several, the newest,
 * its last, first like the messages are.
 */
export function attachmentsOf(event: MatrixEvent, kind: SearchKind): MatrixEvent[] {
    const items = galleryItems(event.getContent());
    if (!items) return [event];
    return items
        .filter((item) => attachmentKinds(item).includes(kind))
        .map((item) => {
            const single = new MatrixEvent({
                ...event.getEffectiveEvent(),
                content: { ...item, msgtype: item.itemtype },
            });
            single.sender = event.sender;
            return single;
        })
        .reverse();
}

/** A part of a message around the first of the words, in pieces, those with a word marked. */
export function snippet(text: string, query?: string): { text: string; hit: boolean }[] {
    const flat = text.replace(/\s+/g, " ").trim();
    const words = searchWords(query).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!words.length) return [{ text: flat, hit: false }];
    const regex = new RegExp(`(${words.join("|")})`, "giu");
    const first = flat.search(regex);
    const start = first > 60 ? flat.indexOf(" ", first - 40) + 1 : 0;
    const shown = (start ? "…" : "") + flat.slice(start, start + 300);
    // Split by a group: every second piece is a word.
    return shown
        .split(regex)
        .map((piece, i) => ({ text: piece, hit: i % 2 === 1 }))
        .filter((piece) => piece.text);
}

/** The end of the day a date field names ("2026-12-30"), in the user's time zone: what was sent before is up to it. */
export function endOfDay(date: string): number {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(year, month - 1, day + 1).getTime();
}

export function startOfDay(date: string): number {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(year, month - 1, day).getTime();
}

/** Results of one search, read page by page. */
export class ChatSearch {
    private from?: string;
    private started = false;
    private onServer: boolean;

    public constructor(
        private readonly client: MatrixClient,
        private readonly room: Room,
        private readonly params: SearchParams,
    ) {
        this.onServer = !room.hasEncryptionStateEvent() && !withoutSearch.has(client.getHomeserverUrl());
    }

    public async next(): Promise<SearchPage> {
        if (this.onServer) {
            const page = await this.searchOnServer();
            if (page) return page;
            this.onServer = false;
        }
        return this.scan();
    }

    /** A page from the homeserver, or undefined when it doesn't have the search. */
    private async searchOnServer(): Promise<SearchPage | undefined> {
        const { kind, query, before } = this.params;
        const base = this.client.getHomeserverUrl().replace(/\/$/, "");
        const url = new URL(`${base}/_synapse/client/telemat/search`);
        url.searchParams.set("room_id", this.room.roomId);
        url.searchParams.set("kind", kind);
        url.searchParams.set("limit", String(PAGE_SIZE));
        if (query?.trim()) url.searchParams.set("q", query.trim());
        if (before) url.searchParams.set("before", String(before));
        if (this.from) url.searchParams.set("from", this.from);
        const response = await authedFetch(this.client, url);
        if (response.status === 404) {
            withoutSearch.add(this.client.getHomeserverUrl());
            return undefined;
        }
        if (!response.ok) throw new Error(`The search answered ${response.status}`);
        const result: {
            events: IEvent[];
            senders: Record<string, { displayname?: string; avatar_url?: string }>;
            end?: string;
        } = await response.json();
        this.from = result.end;
        const events = result.events.map((raw) => {
            const event = new MatrixEvent(raw);
            event.sender = this.sender(raw.sender, result.senders[raw.sender]);
            return event;
        });
        return { events, more: !!result.end };
    }

    /** The next messages of the category among those read here: maybe none yet, with more to read. */
    private async scan(): Promise<SearchPage> {
        const found: MatrixEvent[] = [];
        const mapper = this.client.getEventMapper({ preventReEmit: true });
        if (!this.started) {
            this.started = true;
            if (this.params.before) {
                // Where in the chat the date is: messages are read from there.
                const at = await this.client
                    .timestampToEvent(this.room.roomId, this.params.before, Direction.Backward)
                    .catch(() => undefined);
                if (!at) return { events: [], more: false };
                const context = await this.client.http.authedRequest<{ event?: IEvent; start?: string }>(
                    Method.Get,
                    `/rooms/${encodeURIComponent(this.room.roomId)}/context/${encodeURIComponent(at.event_id)}`,
                    { limit: "0" },
                );
                this.from = context.start;
                if (context.event) found.push(...(await this.matching([mapper(context.event)])));
            }
        }
        for (let i = 0; i < SCAN_PAGES && found.length < PAGE_SIZE; i++) {
            const page = await this.client.createMessagesRequest(
                this.room.roomId,
                this.from ?? null,
                SCAN_PAGE_SIZE,
                Direction.Backward,
            );
            found.push(...(await this.matching(page.chunk.map((raw) => mapper(raw as IEvent)))));
            this.from = page.end;
            if (!page.end) return { events: found, more: false };
        }
        return { events: found, more: true };
    }

    private async matching(events: MatrixEvent[]): Promise<MatrixEvent[]> {
        await Promise.all(events.map((event) => this.client.decryptEventIfNeeded(event).catch(() => {})));
        return events.filter((event) => {
            if (event.getType() !== EventType.RoomMessage || event.isRedacted()) return false;
            if (event.isRelation(RelationType.Replace)) return false;
            if (this.params.before && event.getTs() >= this.params.before) return false;
            event.sender ??= this.sender(event.getSender()!);
            return matchesSearch(event.getContent(), this.params);
        });
    }

    private sender(userId: string, profile?: { displayname?: string; avatar_url?: string }): RoomMember {
        const known = this.room.getMember(userId);
        if (known || !profile) return known ?? new RoomMember(this.room.roomId, userId);
        const member = new RoomMember(this.room.roomId, userId);
        member.setMembershipEvent(
            new MatrixEvent({
                type: EventType.RoomMember,
                room_id: this.room.roomId,
                sender: userId,
                state_key: userId,
                content: { membership: "join", ...profile },
            }),
        );
        return member;
    }
}

/** The homeservers that turned out not to have the search. */
const withoutSearch = new Set<string>();
