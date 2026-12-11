/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import type { Room } from "matrix-js-sdk/src/matrix";
import { type Sorter, SortingAlgorithm } from ".";
import { BaseRecencySorter } from "./BaseRecencySorter";
import { DefaultTagID } from "../tag";

export class RecencySorter extends BaseRecencySorter implements Sorter {
    public get type(): SortingAlgorithm.Recency {
        return SortingAlgorithm.Recency;
    }

    /**
     * Telemat: rooms are sorted by recency, with pinned (favourite) rooms first and low priority (archived) rooms
     * after the others. Muted rooms keep their place, like in Telegram and WhatsApp.
     *
     * For two rooms A and B: if getScore(A) - getScore(B) > 0, A comes after B; if it's 0, recency decides.
     */
    protected getScore(room: Room): number {
        if (room.tags[DefaultTagID.Favourite]) return -1;
        return room.tags[DefaultTagID.LowPriority] ? 2 : 0;
    }
}
