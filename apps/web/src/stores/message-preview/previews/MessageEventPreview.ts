/*
Copyright 2024 New Vector Ltd.
Copyright 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    autoTranscriptText,
    bridgedCallPreview,
    bridgedMediaFailurePreview,
    parseUndelivered,
} from "../../../telemat/bridgeNotices";
import { delivery } from "../../../telemat/delivery";
import { type IContent, type MatrixEvent, MsgType, RelationType } from "matrix-js-sdk/src/matrix";

import { type Preview } from "./Preview";
import { type TagID } from "../../room-list-v3/skip-list/tag";
import { _t, sanitizeForTranslation } from "../../../languageHandler";
import { getSenderName, isSelf, shouldPrefixMessagesIn } from "./utils";
import { sanitizeHtmlText } from "../../../HtmlUtils";
import { sharedPost, sharedPostPreview } from "../../../telemat/sharedPost";
import { CIRCLE_KEY } from "../../../telemat/transcripts";
import { stripHTMLReply, stripPlainReply } from "../../../utils/Reply";

/** Telemat: media by what it is and its caption, as a messenger would, not by a file name like "0198f2….mp4". */
function mediaPreview(msgtype: string | undefined, content: IContent): string | undefined {
    const post = sharedPost(content);
    if (post) return sharedPostPreview(post);
    // A bridge may leave the body empty, when there's no caption.
    const body = typeof content.body === "string" ? content.body.trim() : "";
    const name = body || content.filename;
    const caption = (content.filename && content.filename !== body && body) || undefined;
    switch (msgtype) {
        case MsgType.Image:
            return `📷 ${caption ?? "Photo"}`;
        case MsgType.Video:
            return content[CIRCLE_KEY] === true ? "📹 Video message" : `📹 ${caption ?? "Video"}`;
        case MsgType.Audio:
            return content["org.matrix.msc3245.voice"] ? "🎤 Voice message" : `🎵 ${name || "Audio"}`;
        case MsgType.File:
            return `📎 ${name || "File"}`;
        case MsgType.Location:
            return "📍 Location";
        case "dm.filament.gallery":
        case "m.gallery":
            return `📷 ${body || "Album"}`;
        default:
            return undefined;
    }
}

export class MessageEventPreview implements Preview {
    public getTextFor(event: MatrixEvent, tagId?: TagID, isThread?: boolean): string | null {
        let eventContent = event.getContent();

        if (event.isRelation(RelationType.Replace)) {
            // It's an edit, generate the preview on the new text
            eventContent = event.getContent()["m.new_content"];
        }

        if (!eventContent) return null; // invalid for our purposes

        // The body of a decryption failure is an English placeholder set by the js-sdk
        let body = event.isDecryptionFailure()
            ? _t("timeline|decryption_failure|unable_to_decrypt")
            : (eventContent["body"] ?? "").trim();
        // Telemat: media can come without a text.
        if (!body && !mediaPreview(eventContent["msgtype"], eventContent)) return null; // invalid event, no preview
        // A msgtype is actually required in the spec but the app is a bit softer on this requirement
        const msgtype = eventContent["msgtype"] ?? MsgType.Text;

        const hasHtml = eventContent.format === "org.matrix.custom.html" && eventContent.formatted_body;
        if (hasHtml) {
            body = eventContent.formatted_body;
        }

        // XXX: Newer relations have a getRelation() function which is not compatible with replies.
        if (event.getWireContent()["m.relates_to"]?.["m.in_reply_to"]) {
            // If this is a reply, get the real reply and use that
            if (hasHtml) {
                body = (stripHTMLReply(body) || "").trim();
            } else {
                body = (stripPlainReply(body) || "").trim();
            }
            if (!body) return null; // invalid event, no preview
        }

        if (hasHtml) {
            const sanitised = sanitizeHtmlText(body.replace(/<br\/?>/gi, "\n")); // replace line breaks before removing them
            // run it through DOMParser to fixup encoded html entities
            body = new DOMParser().parseFromString(sanitised, "text/html").documentElement.textContent;
        }

        // Telemat: a bridge's notices, as a messenger would show them in its chat list.
        if (msgtype === MsgType.Notice || msgtype === MsgType.Text) {
            const transcript = autoTranscriptText(eventContent);
            body =
                bridgedCallPreview(eventContent) ??
                bridgedMediaFailurePreview(eventContent) ??
                (parseUndelivered(eventContent) ? "⚠️ Not delivered" : undefined) ??
                (transcript !== undefined ? `🎤 ${transcript}` : body);
        }

        body = mediaPreview(msgtype, eventContent) ?? body;

        if (delivery.failureOf(event)) body = `⚠️ Not delivered: ${body}`;

        body = sanitizeForTranslation(body);

        if (msgtype === MsgType.Emote) {
            return _t("event_preview|m.emote", { senderName: getSenderName(event), emote: body });
        }

        const roomId = event.getRoomId();

        if (isThread || isSelf(event) || (roomId && !shouldPrefixMessagesIn(roomId, tagId))) {
            return body;
        } else {
            return _t("event_preview|m.text", { senderName: getSenderName(event), message: body });
        }
    }
}
