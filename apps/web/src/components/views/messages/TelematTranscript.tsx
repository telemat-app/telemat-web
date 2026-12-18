/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect, useState } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import { forgetTranscript, getTranscript, NEEDS_CONSENT, type TranscriptResult } from "../../../telemat/transcripts";
import { askServerTranscription } from "../../../telemat/transcriptionConsent";
import { TelematFoldableText } from "./TelematFoldableText";
import dis from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import RoomContext, { type TimelineRenderingType } from "../../../contexts/RoomContext";

interface Props {
    mxEvent: MatrixEvent;
    mediaEventHelper?: MediaEventHelper;
}

/** The text of a voice or round video message, under it, like Telegram's transcription. */
export function TelematTranscript({ mxEvent, mediaEventHelper }: Props): JSX.Element | null {
    const client = useContext(MatrixClientContext);
    const [text, setText] = useState<TranscriptResult | undefined>(undefined);
    const { timelineRenderingType } = useContext(RoomContext);
    // Bumped to transcribe again once the user turned on server transcription.
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let live = true;
        setText(undefined);
        void getTranscript(client, mxEvent, mediaEventHelper).then((t) => live && setText(t));
        return () => {
            live = false;
        };
    }, [client, mxEvent, mediaEventHelper, attempt]);

    if (text === undefined)
        return <div className="mx_TelematTranscript mx_TelematTranscript_pending">Transcribing…</div>;
    if (text === NEEDS_CONSENT) {
        return (
            <button
                type="button"
                className="mx_TelematTranscript mx_TelematTranscript_consent"
                onClick={async () => {
                    if (!(await askServerTranscription())) return;
                    forgetTranscript(mxEvent.getId()!);
                    setAttempt((n) => n + 1);
                }}
            >
                Transcribe
            </button>
        );
    }
    if (!text) return null;
    return (
        <TelematFoldableText
            text={text}
            actions={
                <button
                    type="button"
                    title="Put the text in the composer, as a reply to this message, to correct it and send it"
                    onClick={() => editAndSend(mxEvent, text, timelineRenderingType)}
                >
                    Edit and send
                </button>
            }
        />
    );
}

/** The transcription into the composer, as a reply to its voice or video message, to correct and send. */
function editAndSend(mxEvent: MatrixEvent, text: string, timelineRenderingType: TimelineRenderingType): void {
    dis.dispatch({ action: "reply_to_event", event: mxEvent, context: timelineRenderingType });
    dis.dispatch({ action: Action.ComposerInsert, text, timelineRenderingType });
}
