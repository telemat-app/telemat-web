/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// Bridged private chats carry the other person's details in their topic, e.g. "Telegram private chat · @name · +420…"
// or "WhatsApp private chat · +420…".
const BRIDGED_DM_TOPIC_PREFIX = /^\w+ private chat(?: · | with |$)/;
const TOPIC_PHONE = /(?:· |with )\+(\d+)/;
const TOPIC_USERNAME = /· @(\w+)/;

/** Whether a topic is a bridged private chat's. */
export function isBridgedDmTopic(topic: string | undefined): boolean {
    return BRIDGED_DM_TOPIC_PREFIX.test(topic ?? "");
}

/** The phone number of the person of a bridged private chat, as far as its topic has it. */
export function bridgedDmPhone(topic: string | undefined): string | undefined {
    return isBridgedDmTopic(topic) ? TOPIC_PHONE.exec(topic!)?.[1] : undefined;
}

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

// Where the messengers without a link to the chat open: their app, or its web version.
const APP_LINKS: Record<string, string> = {
    "telegram": "tg://",
    "whatsapp": "whatsapp://",
    "signal": "sgnl://",
    "instagram": "https://www.instagram.com/direct/inbox/",
    "facebook messenger": "https://www.facebook.com/messages/",
};

/**
 * Where to open a bridged chat in its messenger, since calls can't be bridged: Telegram resolves a username or a phone
 * number, WhatsApp and Signal a phone number, and Instagram and Facebook the chat's ID, which is the bridge's too.
 * Undefined for other networks and for chats without a link of their own.
 */
export function nativeChatLink(network: string | undefined, topic?: string, chatId?: string): string | undefined {
    const base = network?.split(" · ")[0].toLowerCase();
    const phone = TOPIC_PHONE.exec(topic ?? "")?.[1];
    const username = TOPIC_USERNAME.exec(topic ?? "")?.[1];
    const numericId = /^\d+$/.test(chatId ?? "") ? chatId : undefined;
    // A group's topic is its description, where a name or number isn't the chat's.
    const isPrivate = BRIDGED_DM_TOPIC_PREFIX.test(topic ?? "");
    switch (base) {
        case "telegram":
            if (isPrivate && username) return `tg://resolve?domain=${username}`;
            return isPrivate && phone ? `tg://resolve?phone=${phone}` : undefined;
        case "whatsapp":
            return isPrivate && phone ? `https://wa.me/${phone}` : undefined;
        case "signal":
            return isPrivate && phone ? `https://signal.me/#p/+${phone}` : undefined;
        case "instagram":
            return numericId && `https://www.instagram.com/direct/t/${numericId}/`;
        case "facebook messenger":
            return numericId && `https://www.facebook.com/messages/t/${numericId}/`;
        default:
            return undefined;
    }
}

/** Where a bridged chat's call button goes: the chat in its messenger, or just the messenger's app. */
export function nativeCallLink(network: string, topic?: string, chatId?: string): string | undefined {
    return nativeChatLink(network, topic, chatId) ?? APP_LINKS[network.split(" · ")[0].toLowerCase()];
}
