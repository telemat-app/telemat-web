/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Room } from "matrix-js-sdk/src/matrix";

import dis from "../dispatcher/dispatcher";
import { Action } from "../dispatcher/actions";
import { type ViewRoomPayload } from "../dispatcher/payloads/ViewRoomPayload";
import PlatformPeg from "../PlatformPeg";
import { snackbar } from "./snackbar";

/** Says whose birthday it is: in the app, and with a notification where it may show some. */
export function notifyOfBirthday(room: Room, isTomorrow: boolean): void {
    const text = isTomorrow ? `Tomorrow is ${room.name}'s birthday` : `🎂 Today is ${room.name}'s birthday`;
    snackbar.show({
        text,
        action: {
            label: isTomorrow ? "Open" : "Congratulate",
            onClick: () =>
                dis.dispatch<ViewRoomPayload>({
                    action: Action.ViewRoom,
                    room_id: room.roomId,
                    metricsTrigger: undefined,
                }),
        },
        ms: 20 * 1000,
    });
    const platform = PlatformPeg.get();
    if (!platform?.supportsNotifications() || !platform.maySendNotifications()) return;
    platform.displayNotification(room.name, text, null, room);
}
