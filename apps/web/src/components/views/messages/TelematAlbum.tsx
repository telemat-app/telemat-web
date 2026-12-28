/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useContext, useState } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { SDKContext } from "../../../contexts/SDKContext.ts";
import { COLLAPSE_ABOVE, getPhotoGroupDisplay, hasCaption } from "../../../telemat/albums";

interface Props {
    /** The album's photos and videos, oldest first. */
    events: MatrixEvent[];
    renderItem: (event: MatrixEvent) => ReactNode;
    renderCaption: (event: MatrixEvent) => ReactNode;
}

/** How many items a collapsed album shows; the last one carries the count of the rest. */
const COLLAPSED_ITEMS = 4;

/**
 * An album's photos and videos as one grid. A collapsed album shows its first few items, the last of them with how
 * many more there are, until it is opened, like WhatsApp's photo groups.
 */
export function TelematAlbum({ events, renderItem, renderCaption }: Props): JSX.Element {
    const sdkContext = useContext(SDKContext);
    const [expanded, setExpanded] = useState(false);
    const display = getPhotoGroupDisplay();
    const roomId = events[0].getRoomId();
    const whatsApp = !!roomId && sdkContext.roomListStore.inboxes.inboxOf(roomId).startsWith("WhatsApp");
    const collapsible =
        display === "collapsed"
            ? events.length > COLLAPSED_ITEMS
            : display === "auto" && whatsApp && events.length > COLLAPSE_ABOVE;
    const collapsed = collapsible && !expanded;
    const shown = collapsed ? events.slice(0, COLLAPSED_ITEMS) : events;
    const captioned = events.find(hasCaption);
    const columns = shown.length <= 2 ? shown.length : shown.length === 4 ? 2 : 3;

    const grid = (
        <div className="mx_TelematAlbum" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
            {shown.map((event, i) => (
                <div className="mx_TelematAlbum_item" key={event.getId()}>
                    {renderItem(event)}
                    {collapsed && i === shown.length - 1 && (
                        <button className="mx_TelematAlbum_more" onClick={() => setExpanded(true)}>
                            +{events.length - shown.length + 1}
                        </button>
                    )}
                </div>
            ))}
            {collapsible && expanded && (
                <button className="mx_TelematAlbum_collapse" onClick={() => setExpanded(false)}>
                    Show less
                </button>
            )}
        </div>
    );
    if (!captioned) return grid;
    return (
        <div className="mx_EventTile_content">
            {grid}
            {renderCaption(captioned)}
        </div>
    );
}
