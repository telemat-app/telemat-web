/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type TelematMenuItem } from "@element-hq/web-shared-components";
import { type Room } from "matrix-js-sdk/src/matrix";
import {
    ArrowDownIcon,
    CalendarIcon,
    EditIcon,
    FilterIcon,
    ImageIcon,
    MarkAsReadIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { showBirthday } from "../components/views/dialogs/TelematBirthdayDialog";
import { showChatName } from "../components/views/dialogs/TelematChatNameDialog";
import { showChatWallpaperPicker } from "../components/views/settings/TelematWallpaperPicker";
import { RoomNotificationStateStore } from "../stores/notifications/RoomNotificationStateStore";
import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import { clearRoomNotification } from "../utils/notifications";
import { tagRoom } from "../utils/room/tagRoom";
import { chatFilters } from "./chatFilters";
import { isOneToOne } from "./people";

/** What the user can make their own of a chat: the same in its row's menu and its info. */
export function personalItems(room: Room, chats = [room]): TelematMenuItem[] {
    const items = [
        { label: "Your own name…", Icon: EditIcon, onSelect: () => showChatName(room) },
        { label: "Background…", Icon: ImageIcon, onSelect: () => showChatWallpaperPicker(chats) },
    ];
    if (isOneToOne(room)) items.push({ label: "Birthday…", Icon: CalendarIcon, onSelect: () => showBirthday(room) });
    return items;
}

/** What can be done with a community, a WhatsApp one or one of the user's own, as the group of chats it is in the list. */
export function communityItems(community: Room, chats: Room[]): TelematMenuItem[] {
    const states = chats.map((chat) => ({ chat, state: RoomNotificationStateStore.instance.getRoomState(chat) }));
    const unread = states.filter(({ state }) => state.hasUnreadCount || state.isUnread).map(({ chat }) => chat);
    const isArchived = chats.every((chat) => !!chat.tags[DefaultTagID.LowPriority]);
    const toArchive = chats.filter((chat) => !!chat.tags[DefaultTagID.LowPriority] === isArchived);
    const count = toArchive.length === 1 ? "the chat" : `all ${toArchive.length} chats`;
    const isAlone = chatFilters.communityId === community.roomId;
    const items: TelematMenuItem[] = [];
    if (unread.length > 0) {
        const onSelect = (): void => void Promise.all(unread.map((chat) => clearRoomNotification(chat, chat.client)));
        items.push({ label: "Mark all as read", Icon: MarkAsReadIcon, onSelect });
    }
    items.push({
        label: isAlone ? "Show all chats" : "Show only this community",
        Icon: FilterIcon,
        onSelect: () => chatFilters.toggleCommunity(community.roomId),
    });
    items.push({
        label: `${isArchived ? "Unarchive" : "Archive"} ${count}`,
        Icon: ArrowDownIcon,
        onSelect: () => toArchive.forEach((chat) => tagRoom(chat, DefaultTagID.LowPriority)),
    });
    return items;
}
