/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import type { IBodyProps } from "./IBodyProps";
import { TextualBodyFactory } from "./TextualBodyFactory";
import {
    type BridgedCall,
    type BridgedMediaFailure,
    parseBridgedCall,
    parseBridgedMediaFailure,
} from "../../../telemat/bridgeNotices";
import { MatrixClientPeg } from "../../../MatrixClientPeg";

/**
 * Notices, e.g. from a bridge (Telemat): calls bridged from Telegram and WhatsApp show as calls, media a bridge
 * couldn't bring over as a small badge with the caption as a message, and other notices outlined and grey, so they
 * don't read as something someone wrote.
 */
export function TelematNoticeBody(props: Readonly<IBodyProps>): JSX.Element {
    const body = props.mxEvent.getContent().body;
    if (typeof body === "string") {
        const call = parseBridgedCall(body);
        if (call) {
            const isOutgoing = props.mxEvent.getSender() === MatrixClientPeg.safeGet().getUserId();
            return <BridgedCallView call={call} isOutgoing={isOutgoing} />;
        }
        const failure = parseBridgedMediaFailure(body);
        if (failure) return <NotBridgedView failure={failure} />;
    }
    return <TextualBodyFactory {...props} />;
}

function BridgedCallView({ call, isOutgoing }: { call: BridgedCall; isOutgoing: boolean }): JSX.Element {
    const kind = call.isVideo ? "video call" : "call";
    let title: string;
    if (call.outcome === "missed") title = isOutgoing ? `Cancelled ${kind}` : `Missed ${kind}`;
    else if (call.outcome === "declined") title = `Declined ${kind}`;
    else title = `${isOutgoing ? "Outgoing" : "Incoming"} ${kind}`;
    const failed = call.outcome !== "ended";
    return (
        <div className="mx_EventTile_content mx_TelematCall">
            <span className={"mx_TelematCall_icon" + (failed ? " mx_TelematCall_icon_failed" : "")} aria-hidden>
                {call.isVideo ? "📹" : "📞"}
            </span>
            <span className="mx_TelematCall_text">
                <span className="mx_TelematCall_title">{title}</span>
                <span className="mx_TelematCall_detail">
                    {isOutgoing ? "↗" : "↙"}
                    {call.duration && ` ${call.duration}`}
                </span>
            </span>
        </div>
    );
}

function NotBridgedView({ failure }: { failure: BridgedMediaFailure }): JSX.Element {
    return (
        <div className="mx_EventTile_content mx_TelematNotBridged">
            <span className="mx_TelematNotBridged_badge">
                {mediaIcon(failure.kind)} {failure.kind} · {failure.isPending ? "requested from the phone" : "not bridged"}
            </span>
            {failure.caption && <div className="mx_TelematNotBridged_caption">{failure.caption}</div>}
        </div>
    );
}

function mediaIcon(kind: BridgedMediaFailure["kind"]): string {
    switch (kind) {
        case "Image":
        case "Sticker":
            return "🖼";
        case "Video":
            return "🎞";
        case "Voice message":
        case "Audio":
            return "🎤";
        default:
            return "📎";
    }
}
