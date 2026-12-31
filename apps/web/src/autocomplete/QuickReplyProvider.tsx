/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import { type TimelineRenderingType } from "../contexts/RoomContext";
import { getTelematSettings } from "../telemat/settings";
import AutocompleteProvider from "./AutocompleteProvider";
import { type ICompletion, type ISelectionRange } from "./Autocompleter";
import { TextualCompletion } from "./Components";

/** Telemat: the user's quick replies, offered above the commands when the message starts with "/". */
export default class QuickReplyProvider extends AutocompleteProvider {
    public constructor(_room: Room, renderingType?: TimelineRenderingType) {
        super({ renderingType });
    }

    public async getCompletions(query: string, selection: ISelectionRange): Promise<ICompletion[]> {
        if (!query.startsWith("/") || selection.beginning === false) return [];
        const search = query.slice(1).toLowerCase();
        // By the start of any of its words.
        const matches = (getTelematSettings().quick_replies ?? []).filter((reply) =>
            ` ${reply.toLowerCase()}`.includes(` ${search}`),
        );
        return matches.map((reply) => ({
            type: "quick-reply",
            completion: reply,
            component: <TextualCompletion title={reply} />,
            range: { beginning: true, start: 0, end: query.length },
        }));
    }

    public getName(): string {
        return "Quick replies";
    }

    public renderCompletions(completions: React.ReactNode[]): React.ReactNode {
        return (
            <div className="mx_Autocomplete_Completion_container_pill" aria-label="Quick replies">
                {completions}
            </div>
        );
    }
}
