/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { Direction, EventType, Filter, type IStateEvent, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../customisations/Media";
import DMRoomMap from "../utils/DMRoomMap";
import { openSlides } from "../components/views/dialogs/TelematSlidesDialog";
import { authedFetch } from "./authedFetch";
import { type Slide } from "./SlidesViewModel";

/** A picture a person or chat has or had. */
export interface ProfilePhoto {
    mxc: string;
    /** When it was set, in ms. */
    date?: number;
    /** Whether it's the one they have now. */
    current?: boolean;
}

/** How many of a person's Telegram pictures are asked for at once: each is copied from Telegram the first time. */
const PAGE_SIZE = 10;
/** How far back a chat is read for the pictures there were, in pages of 100 changes. */
const MAX_HISTORY_PAGES = 5;

/** Opens the picture of a chat, or of the person a direct chat is with. Nothing when there's none. */
export function openRoomPhotos(room: Room): void {
    const mxc = roomPhoto(room);
    if (mxc) openProfilePhotos({ client: room.client, room, userId: partnerOf(room), mxc, name: room.name });
}

export function hasRoomPhoto(room: Room): boolean {
    return !!roomPhoto(room);
}

function roomPhoto(room: Room): string | null | undefined {
    const partner = partnerOf(room);
    return room.getMxcAvatarUrl() ?? (partner ? room.getMember(partner)?.getMxcAvatarUrl() : null);
}

function partnerOf(room: Room): string | undefined {
    return DMRoomMap.shared()?.getUserIdForRoomId(room.roomId);
}

/** Opens a person's or chat's picture full screen, with the ones before it to go through. */
export function openProfilePhotos(options: {
    client: MatrixClient;
    room?: Room | null;
    /** Whose pictures; the chat's own without it. */
    userId?: string;
    mxc: string;
    name: string;
}): void {
    const { client, mxc, name } = options;
    if (!mediaFromMxc(mxc, client).srcHttp) return;
    const pages = profilePhotoPages(options);
    const photos: ProfilePhoto[] = [];
    openSlides({
        title: name,
        slides: slidesOf([], mxc, name, client),
        index: 0,
        older: "right",
        loadAtStart: true,
        loadMore: async () => {
            const { value, done } = await pages.next();
            if (done) return undefined;
            photos.push(...value);
            return slidesOf(photos, mxc, name, client);
        },
    });
}

/** The pictures to show: the present one first, whether or not it's listed, and then the others. */
export function withCurrentFirst(photos: ProfilePhoto[], mxc: string): ProfilePhoto[] {
    const listed = photos.find((photo) => photo.current) ?? photos.find((photo) => photo.mxc === mxc);
    return [{ mxc, date: listed?.date, current: true }, ...photos.filter((photo) => photo !== listed)];
}

function slidesOf(photos: ProfilePhoto[], mxc: string, name: string, client: MatrixClient): Slide[] {
    return withCurrentFirst(photos, mxc).map((photo, i) => {
        const media = mediaFromMxc(photo.mxc, client);
        return {
            key: `${i} ${photo.mxc}`,
            name,
            src: media.srcHttp ?? undefined,
            thumbnail: media.getSquareThumbnailHttp(56),
            date: photo.date,
        };
    });
}

async function* profilePhotoPages({
    client,
    room,
    userId,
}: {
    client: MatrixClient;
    room?: Room | null;
    userId?: string;
}): AsyncGenerator<ProfilePhoto[], void> {
    const isTelegram = userId
        ? userId.startsWith("@telegram_")
        : room?.currentState.getStateEvents("m.bridge")[0]?.getContent().protocol?.id === "telegram";
    if (isTelegram) {
        try {
            for (let offset = 0, total = 1; offset < total; offset += PAGE_SIZE) {
                const page = await telegramPhotos(client, userId ? { user: userId } : { room: room!.roomId }, offset);
                total = page.total;
                yield page.photos.map((photo) => ({ ...photo, date: photo.date * 1000 }));
            }
            return;
        } catch (e) {
            // Not their Telegram account, or it's no longer connected: what Matrix knows is left.
            logger.warn("Failed to get the pictures from Telegram", e);
        }
    }
    if (room) yield await pastAvatars(client, room, userId);
}

async function telegramPhotos(
    client: MatrixClient,
    of: { user: string } | { room: string },
    offset: number,
): Promise<{ photos: { mxc: string; date: number; current?: boolean }[]; total: number }> {
    const params = new URLSearchParams({ ...of, offset: String(offset), limit: String(PAGE_SIZE) });
    const url = new URL(`${client.getHomeserverUrl().replace(/\/$/, "")}/_synapse/client/telemat/bridge`);
    url.searchParams.set("bridge", "telegram");
    url.searchParams.set("path", `/v3/seva/profile-photos?${params}`);
    const response = await authedFetch(client, url);
    if (!response.ok) throw new Error(`The bridge answered ${response.status}`);
    return response.json();
}

/** The pictures someone or the chat had before, from the chat's history. */
async function pastAvatars(client: MatrixClient, room: Room, userId?: string): Promise<ProfilePhoto[]> {
    const filter = new Filter(client.getUserId());
    filter.setDefinition({
        room: {
            timeline: userId ? { types: [EventType.RoomMember], senders: [userId] } : { types: [EventType.RoomAvatar] },
        },
    });
    // By picture: a change of the name repeats it, and the first time is when it was set.
    const photos = new Map<string, ProfilePhoto>();
    let from: string | null = null;
    for (let i = 0; i < MAX_HISTORY_PAGES; i++) {
        const page = await client.createMessagesRequest(room.roomId, from, 100, Direction.Backward, filter);
        for (const event of page.chunk) {
            const content = event.content as { avatar_url?: string; url?: string };
            const mxc = userId ? content.avatar_url : content.url;
            if (typeof mxc !== "string" || !mxc.startsWith("mxc://")) continue;
            if (userId && (event as IStateEvent).state_key !== userId) continue;
            photos.set(mxc, { mxc, date: event.origin_server_ts });
        }
        if (!page.end) break;
        from = page.end;
    }
    return [...photos.values()];
}
