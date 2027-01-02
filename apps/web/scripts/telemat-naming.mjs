#!/usr/bin/env node
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// Telemat's words in place of Element's, in English: a chat (any conversation), a group (one with more people) and a
// community (a Matrix space), never a room. Writes res/telemat-naming.json, which config.json's custom_translations_url
// points at, so the en_EN.json files stay as upstream has them. Run it again after merging upstream.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCES = [
    path.resolve(WEB, "src/i18n/strings/en_EN.json"),
    path.resolve(WEB, "../../packages/shared-components/src/i18n/strings/en_EN.json"),
];
const OUT = path.resolve(WEB, "res/telemat-naming.json");
// Translation keys are joined with "|" (KEY_SEPARATOR of the shared components).
const SEPARATOR = "|";

const WORDS = /\b(rooms?|subspaces?|spaces?)\b/gi;
// Placeholders and tags, e.g. %(roomName)s or <spaceLink>, are left alone.
const PROTECTED = /(%\([^)]*\)s|<[^>]*>)/;
// Making a room is making a group: people pick "New group" to get there. The "Rooms" filter leaves the groups.
const GROUP_KEYS = /^(create_room\||action\|(new_room|create_a_room|create_room)$|room_list\|filters\|rooms$)/;
// The space bar, not a Matrix space.
const SKIP_KEYS = /^keyboard\|space$/;
const QUANTITIES = new Set(["zero", "one", "two", "few", "many", "other"]);
const PHRASES = [[/\bchat rooms\b/gi, "chats"]];

function word(found, group) {
    const lower = found.toLowerCase();
    const next = {
        room: group ? "group" : "chat",
        rooms: group ? "groups" : "chats",
        space: "community",
        spaces: "communities",
        subspace: "subcommunity",
        subspaces: "subcommunities",
    }[lower];
    if (found.length > 1 && found === found.toUpperCase()) return next.toUpperCase();
    if (found[0] === found[0].toUpperCase()) return next[0].toUpperCase() + next.slice(1);
    return next;
}

function rename(text, key) {
    const group = GROUP_KEYS.test(key);
    return text
        .split(PROTECTED)
        .map((part, i) => {
            if (i % 2) return part;
            for (const [pattern, next] of PHRASES) part = part.replace(pattern, next);
            return part.replace(WORDS, (found) => word(found, group));
        })
        .join("");
}

function* entries(node, path) {
    for (const [key, value] of Object.entries(node)) {
        const full = path ? `${path}${SEPARATOR}${key}` : key;
        // A plural is an object of strings by quantity (one, other); any other object is a section.
        const plural =
            typeof value === "object" && "other" in value && Object.keys(value).every((q) => QUANTITIES.has(q));
        if (typeof value === "object" && !plural) yield* entries(value, full);
        else yield [full, value, plural];
    }
}

// Said more plainly than by changing a word.
const TEXTS = {
    "settings|notifications|enable_notifications_account": "Notifications on all your devices",
    "settings|notifications|enable_notifications_account_detail": "Off, nothing notifies you anywhere",
    "settings|notifications|enable_notifications_device": "Notifications on this device",
    "settings|notifications|enable_desktop_notifications_session": "Show them over other windows",
    "settings|notifications|show_message_desktop_notification": "Show what the message says",
    "settings|notifications|enable_audible_notifications_session": "Play a sound",
};

const out = Object.fromEntries(Object.entries(TEXTS).map(([key, text]) => [key, { en: text }]));
for (const source of SOURCES) {
    for (const [key, value, plural] of entries(JSON.parse(readFileSync(source, "utf8")), "")) {
        if (SKIP_KEYS.test(key) || key in out) continue;
        const texts = plural ? Object.values(value) : [value];
        if (!texts.some((text) => text.split(PROTECTED).some((part, i) => i % 2 === 0 && new RegExp(WORDS).test(part))))
            continue;
        const renamed = plural
            ? Object.fromEntries(Object.entries(value).map(([q, text]) => [q, rename(text, key)]))
            : rename(value, key);
        out[key] = { en: renamed };
    }
}
const sorted = Object.fromEntries(
    Object.keys(out)
        .sort()
        .map((key) => [key, out[key]]),
);
writeFileSync(OUT, JSON.stringify(sorted, null, 4) + "\n");
console.log(`${Object.keys(out).length} strings -> ${OUT}`);
