/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import PlatformPeg from "../PlatformPeg";
import { MatrixClientPeg } from "../MatrixClientPeg";
import { showLater } from "../components/views/dialogs/TelematLaterDialog";
import { messageText } from "./messageText";
import { type Reminder } from "./reminders";
import { snackbar } from "./snackbar";

/** Says that a reminder's time has come: in the app, and with a notification where it may show some. */
export function notifyOfReminder(reminder: Reminder): void {
    const client = MatrixClientPeg.get();
    const room = client?.getRoom(reminder.roomId);
    if (!client || !room) return;
    snackbar.show({
        text: `Reminder: a message in ${room.name}`,
        action: { label: "Show", onClick: showLater },
        ms: 20 * 1000,
    });

    const platform = PlatformPeg.get();
    if (!platform?.supportsNotifications() || !platform.maySendNotifications()) return;
    void messageText(client, reminder.roomId, reminder.eventId).then(({ event, text }) => {
        if (event) platform.displayNotification(`Reminder: ${room.name}`, text, null, room, event);
    });
}
