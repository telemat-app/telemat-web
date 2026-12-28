/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";

import { getTelematSettings, setTelematSetting } from "./settings";
import { isCircleVideo } from "./transcripts";

/** Which photos and videos make one album: sent this close to each other, up to this many. */
export interface AlbumRules {
    maxGapMs: number;
    maxSize: number;
}

/** A client sends an album's items one after another; Telegram's albums hold up to 10 items. */
export const TELEGRAM_ALBUMS: AlbumRules = { maxGapMs: 3_000, maxSize: 10 };
/** WhatsApp groups the photos someone sends one after another, however many. */
export const WHATSAPP_ALBUMS: AlbumRules = { maxGapMs: 60_000, maxSize: 100 };

/** Whether it's a reply; in a thread, every message refers to the one before for apps without threads. */
export function isReply(event: MatrixEvent): boolean {
    return !!event.replyEventId && !event.getWireContent()["m.relates_to"]?.is_falling_back;
}

/** Whether an event can be one item of an album: a photo or a video that isn't a GIF or a round video. */
export function canBeInAlbum(event: MatrixEvent): boolean {
    if (event.getType() !== EventType.RoomMessage || event.isRedacted() || event.isDecryptionFailure()) return false;
    const content = event.getContent();
    if (content.msgtype !== MsgType.Image && content.msgtype !== MsgType.Video) return false;
    if (content.info?.mimetype === "image/gif" || content.info?.["fi.mau.gif"] || content.info?.["fi.mau.loop"]) {
        return false;
    }
    return !isCircleVideo(event) && !event.status;
}

export function hasCaption(event: MatrixEvent): boolean {
    const content = event.getContent();
    return (
        typeof content.filename === "string" && typeof content.body === "string" && content.filename !== content.body
    );
}

/** The album each album's tile event shows, for the event's body to show the album instead of only its own media. */
const albums = new WeakMap<MatrixEvent, MatrixEvent[]>();

export function setAlbum(tileEvent: MatrixEvent, events: MatrixEvent[] | null): void {
    if (events && events.length > 1) albums.set(tileEvent, events);
    else albums.delete(tileEvent);
}

/** The album, oldest first, an event's tile shows. */
export function getAlbum(tileEvent: MatrixEvent): MatrixEvent[] | undefined {
    return albums.get(tileEvent);
}

/** How albums are shown: every item, or the first few with the count of the rest. */
export type PhotoGroupDisplay = "auto" | "gallery" | "collapsed";

const DISPLAY_KEY = "telemat.photo_group_display";
/** Under Auto, WhatsApp albums of more than this many items are collapsed, like WhatsApp does. */
export const COLLAPSE_ABOVE = 10;

export function getPhotoGroupDisplay(): PhotoGroupDisplay {
    const value = getTelematSettings().photo_groups ?? readLocalDisplay();
    return value === "gallery" || value === "collapsed" ? value : "auto";
}

export function setPhotoGroupDisplay(display: PhotoGroupDisplay): void {
    void setTelematSetting("photo_groups", display);
}

/** Where the setting was kept before it moved to the account, read until it's changed once. */
function readLocalDisplay(): string | null {
    try {
        return localStorage.getItem(DISPLAY_KEY);
    } catch {
        return null;
    }
}
