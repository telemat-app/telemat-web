/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext, useEffect, useState } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import { getTranscript } from "../../../telemat/transcripts";

interface Props {
    mxEvent: MatrixEvent;
    mediaEventHelper?: MediaEventHelper;
}

/** The text of a voice or round video message, under it, like Telegram's transcription. */
export function TelematTranscript({ mxEvent, mediaEventHelper }: Props): JSX.Element | null {
    const client = useContext(MatrixClientContext);
    const [text, setText] = useState<string | null | undefined>(undefined);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        let live = true;
        setText(undefined);
        getTranscript(client, mxEvent, mediaEventHelper).then((t) => live && setText(t));
        return () => {
            live = false;
        };
    }, [client, mxEvent, mediaEventHelper]);

    if (text === undefined) return <div className="mx_TelematTranscript mx_TelematTranscript_pending">Transcribing…</div>;
    if (!text) return null;
    return (
        <div
            className={"mx_TelematTranscript" + (expanded ? " mx_TelematTranscript_expanded" : "")}
            onClick={() => setExpanded(!expanded)}
            title={expanded ? undefined : text}
        >
            {text}
        </div>
    );
}
