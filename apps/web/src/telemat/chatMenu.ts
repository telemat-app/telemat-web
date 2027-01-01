/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type TelematMenuItem } from "@element-hq/web-shared-components";
import { type Room } from "matrix-js-sdk/src/matrix";
import { CalendarIcon, EditIcon, ImageIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { showBirthday } from "../components/views/dialogs/TelematBirthdayDialog";
import { showChatName } from "../components/views/dialogs/TelematChatNameDialog";
import { showChatWallpaperPicker } from "../components/views/settings/TelematWallpaperPicker";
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
