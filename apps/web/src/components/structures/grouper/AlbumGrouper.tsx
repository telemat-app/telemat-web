/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type ReactNode } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { BaseGrouper } from "./BaseGrouper";
import { type WrappedEvent } from "../MessagePanel";
import type MessagePanel from "../MessagePanel";
import { SDKContextClass } from "../../../contexts/SDKContextClass";
import {
    type AlbumRules,
    canBeInAlbum,
    hasCaption,
    isReply,
    setAlbum,
    TELEGRAM_ALBUMS,
    WHATSAPP_ALBUMS,
} from "../../../telemat/albums";

/**
 * Shows photos and videos that one sender sent together, as separate events, as one gallery, like Telegram's albums
 * and WhatsApp's photo groups. The gallery is the tile of the album's newest event, so its read receipts and time
 * stay; replying or reacting to it applies to that event.
 */
export class AlbumGrouper extends BaseGrouper {
    public static canStartGroup = function (panel: MessagePanel, { event, shouldShow }: WrappedEvent): boolean {
        return !!shouldShow && !panel.props.disableGrouping && canBeInAlbum(event);
    };

    private readonly rules: AlbumRules;
    /** The album's items, oldest first. */
    private readonly items: WrappedEvent[];

    public constructor(
        panel: MessagePanel,
        firstEventAndShouldShow: WrappedEvent,
        prevEvent: MatrixEvent | null,
        lastShownEvent: MatrixEvent | undefined,
        nextEvent: WrappedEvent | null,
        nextEventTile?: MatrixEvent | null,
    ) {
        super(panel, firstEventAndShouldShow, prevEvent, lastShownEvent, nextEvent, nextEventTile);
        const roomId = firstEventAndShouldShow.event.getRoomId();
        const network = roomId ? SDKContextClass.instance.roomListStore.inboxes.inboxOf(roomId) : "";
        this.rules = network.startsWith("WhatsApp") ? WHATSAPP_ALBUMS : TELEGRAM_ALBUMS;
        this.events = [firstEventAndShouldShow];
        this.items = [firstEventAndShouldShow];
    }

    public shouldGroup({ event, shouldShow }: WrappedEvent): boolean {
        // Events that aren't shown, like edits, don't split an album.
        if (!shouldShow) return true;
        const previous = this.items[this.items.length - 1].event;
        return (
            canBeInAlbum(event) &&
            this.items.length < this.rules.maxSize &&
            // The reply is the last one of an album, the one whose tile is shown.
            !isReply(previous) &&
            event.getSender() === previous.getSender() &&
            event.getTs() - previous.getTs() >= 0 &&
            event.getTs() - previous.getTs() <= this.rules.maxGapMs &&
            // An album has a single caption.
            (!hasCaption(event) || !this.items.some((item) => hasCaption(item.event)))
        );
    }

    public add(ev: WrappedEvent): void {
        this.events.push(ev);
        if (ev.shouldShow) this.items.push(ev);
    }

    public getTiles(): ReactNode[] {
        const panel = this.panel;
        const tile = this.items[this.items.length - 1];
        setAlbum(
            tile.event,
            this.items.map((item) => item.event),
        );
        const ret: ReactNode[] = panel.getTilesForEvent(
            this.prevEvent,
            tile,
            tile.event === this.lastShownEvent,
            false,
            this.nextEvent,
            this.nextEventTile,
        );
        // Every read marker within the album goes after it.
        for (const { event } of this.events) {
            const readMarker = panel.readMarkerForEvent(event.getId()!, event === this.lastShownEvent);
            if (readMarker) ret.push(readMarker);
        }
        return ret;
    }

    public getNewPrevEvent(): MatrixEvent {
        return this.items[this.items.length - 1].event;
    }
}
