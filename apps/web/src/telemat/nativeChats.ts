/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// Bridged private chats carry the other person's details in their topic, e.g. "Telegram private chat · @name · +420…"
// or "WhatsApp private chat · +420…".
const BRIDGED_DM_TOPIC_PREFIX = /^\w+ private chat(?: · |$)/;
const TOPIC_PHONE = /· \+(\d+)/;
const TOPIC_USERNAME = /· @(\w+)/;

/**
 * The line shown under a room's name: the first line of the topic, which is a bridged group's description; a bridged
 * private chat's topic starts with e.g. "Telegram private chat · ", which the inbox already tells, so only the
 * details after it are kept, such as the username and phone number.
 */
export function roomSubtitle(topic: string | undefined): string | undefined {
    const line = topic
        ?.split("\n")
        .map((l) => l.trim())
        .find((l) => l.length > 0);
    const subtitle = line?.replace(BRIDGED_DM_TOPIC_PREFIX, "");
    return subtitle?.trim() ? subtitle : undefined;
}

/**
 * Where to open a bridged chat in its messenger, since calls can't be bridged: Telegram resolves a username or a phone
 * number, WhatsApp a phone number. Undefined for networks and chats without a link.
 */
export function nativeChatLink(network: string | undefined, topic: string | undefined): string | undefined {
    if (!network || !topic) return undefined;
    const base = network.split(" · ")[0].toLowerCase();
    const phone = TOPIC_PHONE.exec(topic)?.[1];
    if (base === "telegram") {
        const username = TOPIC_USERNAME.exec(topic)?.[1];
        if (username) return `tg://resolve?domain=${username}`;
        if (phone) return `tg://resolve?phone=${phone}`;
        return undefined;
    }
    if (base === "whatsapp" && phone) return `https://wa.me/${phone}`;
    return undefined;
}
