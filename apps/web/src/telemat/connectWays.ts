/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type LoginFlow, text } from "./bridgeLogin";

/**
 * The ways to sign in to a messenger as people are offered them: few, in plain words, the easiest first. The bridges'
 * own list is for those who know how a bridge works. The same rules are in Telemat for Android (ConnectWays.kt).
 */
export interface ConnectWay {
    /** The bridge's login flow. */
    id: string;
    title: string;
    detail: string;
}

export interface ConnectWays {
    /** Offered at once. */
    main: ConnectWay[];
    /** Behind "Other ways": for when those don't work. */
    other: ConnectWay[];
}

interface KnownWay {
    title: string;
    detail: string;
    isOther?: boolean;
    /** Shows a code to scan with the phone, which a phone can't do with its own screen. */
    isScan?: boolean;
}

const COOKIES = "Copies your sign-in from the browser. Takes some skill on a computer";

/** By bridge, then by login flow, in the order offered. */
const KNOWN: Record<string, Record<string, KnownWay>> = {
    telegram: {
        qr: {
            title: "Scan a code",
            detail: "On your phone, open Telegram → Settings → Devices → Link Desktop Device",
            isScan: true,
        },
        phone: { title: "Use your phone number", detail: "Telegram sends you a code" },
    },
    whatsapp: {
        qr: {
            title: "Scan a code",
            detail: "On your phone, open WhatsApp → Settings → Linked devices → Link a device",
            isScan: true,
        },
        phone: { title: "Use your phone number", detail: "You get a code to type into WhatsApp on your phone" },
    },
    signal: {
        qr: {
            title: "Scan a code",
            detail: "On your phone, open Signal → Settings → Linked devices → +",
            isScan: true,
        },
    },
    instagram: {
        "android": { title: "Username and password", detail: "Like in the Instagram app" },
        "instagram-password": {
            title: "Username and password, like on the website",
            detail: "If the first way doesn't work",
            isOther: true,
        },
        "instagram": { title: "From your browser", detail: COOKIES, isOther: true },
    },
    messenger: {
        "messenger-lite": { title: "Email or phone, and password", detail: "Those of your Facebook account" },
        "messenger-lite-android": {
            title: "Email or phone, and password, another way",
            detail: "If the first way doesn't work",
            isOther: true,
        },
        "messenger": { title: "From your browser, at messenger.com", detail: COOKIES, isOther: true },
        "facebook": { title: "From your browser, at facebook.com", detail: COOKIES, isOther: true },
    },
};

/** Never offered: for bots and for those who have a session's keys at hand. */
const HIDDEN = ["bot", "manual"];

/**
 * @param onPhone - whether Telemat is on a phone, most likely the one with the messenger: the codes to scan come last
 */
export function connectWays(bridge: string, flows: LoginFlow[], onPhone: boolean): ConnectWays {
    const known = KNOWN[bridge] ?? {};
    const offered = new Map(flows.map((flow) => [flow.id, flow]));
    const ways = Object.entries(known).filter(([id]) => offered.has(id));
    if (onPhone) ways.sort(([, a], [, b]) => Number(a.isScan ?? false) - Number(b.isScan ?? false));

    // On a phone the messenger is most likely there too: its number comes first, and scanning is for another phone.
    const isOther = (way: KnownWay): boolean =>
        way.isOther || (onPhone && !!way.isScan && ways.some(([, known]) => !known.isScan && !known.isOther));
    const main = ways.filter(([, way]) => !isOther(way)).map(([id, way]) => toWay(id, way, onPhone));
    const other = ways.filter(([, way]) => isOther(way)).map(([id, way]) => toWay(id, way, onPhone));
    // What a newer bridge adds is in its own words.
    const added = flows
        .filter((flow) => !known[flow.id] && !HIDDEN.includes(flow.id))
        .map((flow) => ({ id: flow.id, title: text(flow.name) || flow.id, detail: text(flow.description) }));
    return main.length > 0 ? { main, other: [...other, ...added] } : { main: [...other, ...added], other: [] };
}

function toWay(id: string, way: KnownWay, onPhone: boolean): ConnectWay {
    const detail =
        way.isScan && onPhone ? "Needs a second screen: open Telemat on a computer and scan it there" : way.detail;
    return { id, title: way.title, detail };
}

/** What to do with the code on the screen; the bridge's own words where we have none. */
export function scanHelp(bridge: string): string | undefined {
    return KNOWN[bridge]?.qr?.detail;
}

/** What a bridge of one's own on the phone means, in place of connectFacts(): the same words as on the phone. */
export function connectFactsOnPhone(name: string, owner?: string): { title: string; detail: string }[] {
    return [
        {
            title: `${name} is connected on your phone`,
            detail: `The server never gets access to your ${name} account. ${name}'s own app keeps working.`,
        },
        {
            title: "Nobody else can read your messages",
            detail: `They go to your other devices end-to-end encrypted. ${owner ?? "Whoever runs the server"} could see the names of people and groups and when there's a message, but not what's in it.`,
        },
        {
            title: "The phone has to be on and online",
            detail: `Else new messages wait until it is. On a new phone, connect ${name} again and go on with the same chats. ${name} doesn't officially support this, and may sign you out or limit your account.`,
        },
    ];
}

/** Messengers whose chats are end-to-end encrypted, which their copies on the server aren't. */
const ENCRYPTED = ["whatsapp", "signal"];

/** What connecting means for one's chats, in three points: where they are, who could read them, the way back. */
export function connectFacts(bridge: string, name: string, owner?: string): { title: string; detail: string }[] {
    const encrypted = ENCRYPTED.includes(bridge)
        ? `${name} encrypts them end to end, but the copies here aren't`
        : "The copies here aren't end-to-end encrypted";
    return [
        {
            title: `Your ${name} chats are copied here`,
            detail: `Messages and files are kept on this server, so you have them on all your devices. ${name}'s own app keeps working.`,
        },
        {
            title: `${owner ?? "Whoever runs this server"} could read them`,
            detail: `${encrypted}: ${owner ? `${owner}, who runs this server,` : "whoever runs this server"} has the technical means to. Other people on it can't.`,
        },
        {
            title: "You can disconnect at any time",
            detail: `Until then the server stays signed in for you; it doesn't keep your password. ${name} doesn't officially support this, and may sign you out or limit your account.`,
        },
    ];
}
