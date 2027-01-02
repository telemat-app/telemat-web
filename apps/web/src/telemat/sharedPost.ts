/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type IContent, MsgType } from "matrix-js-sdk/src/matrix";

/**
 * A reel, post or story someone shared on Instagram or Messenger. The bridges send its picture with a caption of a link,
 * and sometimes a title and what it was a reply to. Telemat for Android has the same (SharedPost.kt).
 */
export interface SharedPost {
    kind: "Reel" | "Post" | "Story" | "Video" | "Event" | "Listing";
    network: "Instagram" | "Facebook" | "Threads";
    url: string;
    /** What the post says, or whose it is. */
    title?: string;
    text?: string;
    /** E.g. "Replied to @anna's story". */
    context?: string;
}

const HOSTS: [RegExp, SharedPost["network"]][] = [
    [/^(?:www\.)?instagram\.com$/, "Instagram"],
    [/^(?:(?:www|m|web|l)\.)?facebook\.com$|^fb\.(?:watch|me)$/, "Facebook"],
    [/^(?:www\.)?threads\.(?:net|com)$/, "Threads"],
];

const KINDS: [RegExp, SharedPost["kind"]][] = [
    [/^\/(?:[\w.]+\/)?(?:reels?|share\/r)\//, "Reel"],
    [/^\/stories\/|^\/story\.php/, "Story"],
    [/^\/(?:tv|watch|share\/v)\b|\/videos\//, "Video"],
    [/^\/events\//, "Event"],
    [/^\/marketplace\//, "Listing"],
];

// A link of a bridge's: with itself as its text, in angle brackets, or on a line of its own.
const LINK = /\[(https?:\/\/[^\]\s]+)\]\(https?:\/\/[^)\s]+\)|<(https?:\/\/[^>\s]+)>|^(https?:\/\/\S+)$/gm;

function parseLink(link: string): Pick<SharedPost, "kind" | "network"> | undefined {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return undefined;
    }
    const network = HOSTS.find(([host]) => host.test(url.hostname))?.[1];
    if (!network) return undefined;
    return { network, kind: KINDS.find(([path]) => path.test(url.pathname))?.[1] ?? "Post" };
}

/** The shared post a message's caption tells of, or undefined for anything else, e.g. a photo with a caption. */
export function parseSharedPost(caption: string): SharedPost | undefined {
    for (const match of caption.matchAll(LINK)) {
        const url = match[1] ?? match[2] ?? match[3];
        const link = parseLink(url);
        if (!link) continue;
        const lines = caption
            .replace(LINK, "")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
        const context = lines.filter((line) => line.startsWith(">")).map((line) => line.slice(1).trim());
        const rest = lines.filter((line) => !line.startsWith(">"));
        const bold = /^\*\*(.+)\*\*$/.exec(rest[0] ?? "")?.[1];
        if (bold) rest.shift();
        return {
            ...link,
            url,
            title: bold,
            text: rest.join("\n") || undefined,
            context: context.join(" ") || undefined,
        };
    }
    return undefined;
}

/** The shared post a message is, if it has a picture or a video with one's caption. */
export function sharedPost(content: IContent): SharedPost | undefined {
    if (content.msgtype !== MsgType.Image && content.msgtype !== MsgType.Video) return undefined;
    if (typeof content.body !== "string" || !content.filename || content.body === content.filename) return undefined;
    return parseSharedPost(content.body);
}

/** For the chat list: "🎬 Reel · Title". */
export function sharedPostPreview({ kind, title, text, context }: SharedPost): string {
    const icon = { Reel: "🎬", Video: "📹", Story: "📷", Post: "📷", Event: "📅", Listing: "🏷️" }[kind];
    return [`${icon} ${context ?? kind}`, title ?? text?.split("\n")[0]].filter(Boolean).join(" · ");
}
