/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import { MsgType } from "matrix-js-sdk/src/matrix";
import { PlaySolidIcon, PopOutIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type SharedPost } from "../../../telemat/sharedPost";

interface Props {
    post: SharedPost;
    msgtype?: string;
    /** The picture, or the video when the bridge brought it over. */
    children: ReactNode;
}

/**
 * A reel, post or story shared on Instagram or Messenger, as a card: its picture, what it is, and its title. All of it
 * opens the post, but a video that's here plays here.
 */
export function TelematSharedPost({ post, msgtype, children }: Props): JSX.Element {
    const { kind, network, url, title, text, context } = post;
    const isHere = msgtype === MsgType.Video;
    const link = { href: url, target: "_blank", rel: "noreferrer noopener" };
    return (
        <div className="mx_EventTile_content mx_TelematSharedPost">
            {context && <div className="mx_TelematSharedPost_context">{context}</div>}
            <div className="mx_TelematSharedPost_media">
                {children}
                {!isHere && (
                    <a {...link} className="mx_TelematSharedPost_open" aria-label={`${kind} on ${network}`}>
                        {(kind === "Reel" || kind === "Video") && (
                            <span className="mx_TelematSharedPost_play">
                                <PlaySolidIcon />
                            </span>
                        )}
                    </a>
                )}
            </div>
            <a {...link} className="mx_TelematSharedPost_info">
                {title && <strong>{title}</strong>}
                {text && <span className="mx_TelematSharedPost_text">{text}</span>}
                <span className="mx_TelematSharedPost_origin">
                    {kind} on {network}
                    <PopOutIcon />
                </span>
            </a>
        </div>
    );
}
