/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import DecoratedRoomAvatar from "../../avatars/DecoratedRoomAvatar";
import { type ChatOrigin, networkLogo } from "../../../../telemat/origin";

/** A search result's avatar with its messenger's logo, like the chat list's. */
export function OriginAvatar({ room, size }: { room: Room; size: string }): JSX.Element {
    const logo = networkLogo(room);
    return (
        <span className="mx_TelematAvatar mx_TelematAvatar_small">
            <DecoratedRoomAvatar room={room} size={size} tooltipProps={{ tabIndex: -1 }} />
            {logo && <img className="mx_TelematAvatar_network" src={logo} alt="" />}
        </span>
    );
}

/** Where a search result comes from, e.g. "WhatsApp"; the raw Matrix ID only on hover. */
export function OriginDetails({ id, origin }: { id: string; origin: ChatOrigin }): JSX.Element {
    return (
        <div id={id} className="mx_SpotlightDialog_result_details" title={origin.address}>
            {origin.label}
        </div>
    );
}
