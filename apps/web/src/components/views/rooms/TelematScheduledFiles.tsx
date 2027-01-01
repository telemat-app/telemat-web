/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useMemo, useState } from "react";
import { EventType, type IContent, MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { PlaySolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { hasScheduledFiles, type ScheduledMessage } from "../../../telemat/scheduled";
import { MediaEventHelper } from "../../../utils/MediaEventHelper";

/** How many files are shown; the last tile says how many more there are. */
const MAX_TILES = 5;

/** The photos and files of a scheduled message, small. */
export function ScheduledFiles({ message }: { message: ScheduledMessage }): JSX.Element | null {
    if (!hasScheduledFiles(message)) return null;
    const { parts } = message;
    const shown = parts.length > MAX_TILES ? parts.slice(0, MAX_TILES - 1) : parts;
    return (
        <span className="mx_TelematScheduledFiles">
            {shown.map(({ delayId, content }) => (
                <FileTile key={delayId} content={content} />
            ))}
            {parts.length > shown.length && (
                <span className="mx_TelematScheduledFiles_tile">+{parts.length - shown.length}</span>
            )}
        </span>
    );
}

function FileTile({ content }: { content: IContent }): JSX.Element {
    const [src, setSrc] = useState<string | null>(null);
    const name = content.filename ?? content.body;
    const isVideo = content.msgtype === MsgType.Video;
    // The list is read again every now and then, with the same files.
    const uri = content.file?.url ?? content.url;
    const isPicture = isVideo || content.msgtype === MsgType.Image;
    const event = useMemo(
        () => new MatrixEvent({ type: EventType.RoomMessage, content }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [uri],
    );

    useEffect(() => {
        if (!isPicture) return;
        const helper = new MediaEventHelper(event);
        let isCurrent = true;
        void (async () => {
            const thumbnail = await helper.thumbnailUrl.value;
            // A small photo has no thumbnail.
            const url = thumbnail ?? (isVideo ? null : await helper.sourceUrl.value);
            if (isCurrent) setSrc(url);
            else helper.destroy();
        })().catch((e) => logger.warn("Couldn't show a scheduled photo", e));
        return () => {
            isCurrent = false;
            helper.destroy();
        };
    }, [event, isPicture, isVideo]);

    if (!isPicture) {
        return (
            <span className="mx_TelematScheduledFiles_name" title={name}>
                {name}
            </span>
        );
    }
    return (
        <span className="mx_TelematScheduledFiles_tile" title={name}>
            {src && <img src={src} alt={name} />}
            {isVideo && <PlaySolidIcon width="16px" height="16px" />}
        </span>
    );
}
