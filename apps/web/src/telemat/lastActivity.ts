/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import { formatRelativeTime } from "../DateUtils";
import SettingsStore from "../settings/SettingsStore";
import { getLastTimestamp } from "../stores/room-list-v3/skip-list/sorters/utils/getLastTimestamp";

/** When the chat was last active, in ms since the epoch, or 0 when it isn't known. */
export function lastActivity(room: Room): number {
    const ts = getLastTimestamp(room, room.client.getSafeUserId());
    return ts && ts !== Number.MAX_SAFE_INTEGER && ts > 0 ? ts : 0;
}

/** When the chat was last active, next to its name like in Telemat for Android: a time today, else a date. */
export function lastActivityTime(room: Room): string | undefined {
    const ts = lastActivity(room);
    return ts ? formatRelativeTime(new Date(ts), SettingsStore.getValue("showTwelveHourTimestamps")) : undefined;
}
