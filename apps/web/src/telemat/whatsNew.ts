/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { GenericToast } from "@element-hq/web-shared-components";

import Modal from "../Modal";
import ToastStore from "../stores/ToastStore";
import TelematWhatsNewDialog from "../components/views/dialogs/TelematWhatsNewDialog";

const SEEN_KEY = "telemat_whats_new_seen";
const TOAST_KEY = "telemat_whats_new";

export interface News {
    /** The day it came out, which also orders the entries. */
    date: string;
    items: string[];
}

/** Newest first. An entry added on top is announced once on every device. */
export const NEWS: News[] = [
    {
        date: "2027-01-05",
        items: [
            "“Same person as…”, in a chat's menu, is one list now: tick everyone who is the same person, or untick someone. Similar names come first, in any alphabet.",
            "Every chat says which messenger it's on, and which of your accounts, at its top.",
            "What bridges do in the background, and their long technical names, aren't shown any more.",
            "Settings are in the same order and words as in the Android app.",
            "Much faster with many chats, and older Telegram chats are brought in too.",
        ],
    },
    {
        date: "2027-01-04",
        items: [
            "Someone you write with on several messengers is one row: their newest chat, with the logos of the others beside the time. Tap those to unfold them; a chat with something new shows by itself.",
            "“Your own name…”, in a chat's menu or its info, calls people and groups what you call them. Only you see it.",
            "Chat backgrounds are a pattern on the app's own colours now, and the chat list has a patch of it too. “Background…”, in a chat's menu or its info, gives one chat its own.",
            "Photos, albums and quiet chats have their last message in the chat list again.",
        ],
    },
    {
        date: "2027-01-03",
        items: [
            "Settings → Calm: focus on your favourite chats, let groups notify together a few times a day, an evening mode with warmer colours, dots instead of numbers, and a chat list with the names only.",
            "Chat backgrounds blend in with the whole chat, are smaller, and there are 21 more, from Vietnam to Samoa. They start with carpets and change every hour; both can be turned off in Settings → Appearance.",
            "Birthdays can be filled in from Telegram: “Birthday…” in a chat's menu.",
        ],
    },
    {
        date: "2027-01-02",
        items: [
            "Chat backgrounds: ornaments of many cultures, from Petrykivka flowers to Bukhara carpets, woven robots and holidays. Settings → Appearance, or “Background…” in a chat's menu.",
            "Birthdays: “Birthday…” in a chat's menu. You're reminded in the morning, and there's a cake by their name that day.",
            "Share or download several files at once: “Select files” in the menu of a photo or a file.",
            "Verify another device with a code, when a verification request doesn't appear: Settings → Devices.",
            "On phones, hold the send button to schedule a message; it's also in More options. With a mouse, click it with the right button.",
        ],
    },
    {
        date: "2027-01-01",
        items: [
            "Photos and files can be scheduled too: attach them and press the clock. Deleted before it's sent, a scheduled message's files are deleted from the server as well.",
            "“Show deleted message”, in a deleted message's menu, shows what it said, if you keep deleted messages: Settings → Preferences.",
            "A chat deleted on Telegram, WhatsApp, Instagram or Messenger stays here, in Archived chats.",
            "Settings → Help & About says what’s synced between your devices and with your other messengers.",
        ],
    },
    {
        date: "2026-12-31",
        items: [
            "Someone you write with on several messengers is one row in your chats: tap it to choose the messenger. Those with the same phone number are joined on their own; for others, hold the chat and pick “Same person as…”.",
            "Remind me, in a message's menu, brings it back later. The Unanswered filter shows who waits for your answer.",
            "Translate, in a message's menu, and Catch me up, in a chat with many unread messages.",
            "Undo, for 5 seconds after sending to another messenger. A message a messenger didn't take says so, with Try again.",
            "Quick replies, in More options or by typing “/”. Quiet hours for each messenger, in Settings → Notifications.",
        ],
    },
    {
        date: "2026-12-30",
        items: [
            "Scheduled messages, above your chats and in the menu under your picture, lists those of every chat: change, send or delete them there.",
        ],
    },
    {
        date: "2026-12-24",
        items: [
            "A bar above the chats tells when a new version is ready: Update reloads Telemat, with your screen kept until it's done.",
            "Install Telemat, in the menu under your picture, adds it to the home screen as an app.",
            "A button takes you back to the top of the chat list.",
            "In the filters, a messenger's communities are behind Communities; archived ones are only in Archived chats.",
            "Archived chats only offers the messengers, accounts and communities that have some, and stays open when you reload.",
            "Voice and video messages start recording once you've allowed the microphone or camera.",
        ],
    },
    {
        date: "2026-12-23",
        items: [
            "Your recent chats show within seconds; the rest load in the background.",
            "Record round video messages: More options → Video message. On phones, voice messages have a button too.",
            "Search looks in the messenger or community you have open first. Remove its label to search everywhere.",
            "On phones, swipe the chat list sideways to go to the next tab.",
            "Locations show on a map.",
            "The call button opens the chat in Signal, Instagram and Messenger too.",
            "My QR code, in the menu under your picture, for others to add you.",
        ],
    },
    {
        date: "2026-12-18",
        items: [
            "Telemat fits phones: tabs on top, one chat on the whole screen, a New chat button. Add it to the home screen from the browser's menu to use it as an app.",
            "Drafts follow you to your other devices.",
            "Scheduled messages can be changed before they're sent; Saved messages keep notes to yourself.",
            "“typing…” in the chat list.",
        ],
    },
];

/** What to announce, given the newest entry already seen; nothing on a device that's new to Telemat. */
export function unseenNews(seen: string | null, news = NEWS): News[] {
    return seen === null ? [] : news.filter((n) => n.date > seen);
}

function markSeen(): void {
    localStorage.setItem(SEEN_KEY, NEWS[0].date);
}

export function showWhatsNew(news = NEWS): void {
    ToastStore.sharedInstance().dismissToast(TOAST_KEY);
    markSeen();
    Modal.createDialog(TelematWhatsNewDialog, { news });
}

/** Announces what came out since the last visit. */
export function announceWhatsNew(): void {
    let seen = localStorage.getItem(SEEN_KEY);
    // Signing in starts with an empty storage: no chat was opened on this device yet.
    if (seen === null && !localStorage.getItem("mx_last_room_id")) return markSeen();
    // Used from before there were announcements.
    seen ??= "2026-12-18";
    const news = unseenNews(seen);
    if (!news.length) return;
    ToastStore.sharedInstance().addOrReplaceToast({
        key: TOAST_KEY,
        title: "What's new in Telemat",
        props: {
            description: news[0].items[0],
            primaryLabel: "See all",
            onPrimaryClick: () => showWhatsNew(news),
            secondaryLabel: "Dismiss",
            onSecondaryClick: () => {
                markSeen();
                ToastStore.sharedInstance().dismissToast(TOAST_KEY);
            },
        },
        component: GenericToast,
        priority: 10,
    });
}
