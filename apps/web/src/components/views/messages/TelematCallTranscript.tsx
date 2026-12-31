/*
 * Copyright (c) 2026 Vsevolod Hulchuk.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial.
 * Please see LICENSE files in the repository root for full details.
 */

/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import React, { type JSX, useState } from "react";

import { assistant, mayUse } from "../../../telemat/assistant";
import { type CallTranscript } from "../../../telemat/callTranscript";
import { TelematFoldableText } from "./TelematFoldableText";

// Summaries asked for here, only for this user, so they stay when the message scrolls out of sight and back.
const asked = new Map<string, string>();

/** A call's transcript: its summary, if there's one, and the whole text folded under it. */
export function CallTranscriptView({
    transcript,
    event,
}: {
    transcript: CallTranscript;
    event: MatrixEvent;
}): JSX.Element {
    const id = event.getId() ?? "";
    const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
    const summary = transcript.summary ?? asked.get(id);

    const sumUp = async (): Promise<void> => {
        if (!(await mayUse(event.isEncrypted()))) return;
        setState("loading");
        try {
            asked.set(id, (await assistant.summarizeCall(transcript.lines)).text);
            setState("idle");
        } catch (e) {
            logger.warn("Couldn't sum up a call", e);
            setState("failed");
        }
    };

    const canSumUp = !summary && assistant.isOffered && transcript.lines.length > 3;
    return (
        <div className="mx_EventTile_content mx_TelematAutoTranscript mx_TelematCallTranscript">
            <span className="mx_TelematAutoTranscript_label">📝 {transcript.title}</span>
            {summary && <div className="mx_TelematCallTranscript_summary">{summary}</div>}
            <TelematFoldableText
                text={transcript.text}
                actions={
                    canSumUp && (
                        <button type="button" disabled={state === "loading"} onClick={() => void sumUp()}>
                            {state === "loading"
                                ? "Summing up…"
                                : state === "failed"
                                  ? "Couldn't sum it up. Try again"
                                  : "Sum up"}
                        </button>
                    )
                }
            />
        </div>
    );
}
