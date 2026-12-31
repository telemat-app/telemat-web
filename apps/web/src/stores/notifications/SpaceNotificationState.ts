/*
Copyright 2024 New Vector Ltd.
Copyright 2021, 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { people, PEOPLE_UPDATE_EVENT } from "../../telemat/people";
import { throttle } from "lodash";
import { type Room } from "matrix-js-sdk/src/matrix";

import { NotificationLevel } from "./NotificationLevel";
import { arrayDiff } from "../../utils/arrays";
import { type RoomNotificationState } from "./RoomNotificationState";
import { NotificationState, NotificationStateEvents } from "./NotificationState";
import { RoomNotificationStateStore } from "./RoomNotificationStateStore";

export class SpaceNotificationState extends NotificationState {
    public rooms: Room[] = []; // exposed only for tests
    private states: { [spaceId: string]: RoomNotificationState } = {};

    public constructor() {
        super();
        people.on(PEOPLE_UPDATE_EVENT, this.onRoomNotificationStateUpdate);
    }

    public get symbol(): string | null {
        return this._level === NotificationLevel.Unsent ? "!" : null;
    }

    public setRooms(rooms: Room[]): void {
        const oldRooms = this.rooms;
        const diff = arrayDiff(oldRooms, rooms);
        this.rooms = rooms;
        for (const oldRoom of diff.removed) {
            const state = this.states[oldRoom.roomId];
            if (!state) continue; // We likely just didn't have a badge (race condition)
            delete this.states[oldRoom.roomId];
            state.off(NotificationStateEvents.Update, this.onRoomNotificationStateUpdate);
        }
        for (const newRoom of diff.added) {
            const state = RoomNotificationStateStore.instance.getRoomState(newRoom);
            state.on(NotificationStateEvents.Update, this.onRoomNotificationStateUpdate);
            this.states[newRoom.roomId] = state;
        }

        this.calculateTotalState();
    }

    public getFirstRoomWithNotifications(): string | undefined {
        return Object.values(this.states).find((state) => state.level >= this.level)?.room.roomId;
    }

    public destroy(): void {
        super.destroy();
        people.off(PEOPLE_UPDATE_EVENT, this.onRoomNotificationStateUpdate);
        this.calculateTotalState.cancel();
        for (const state of Object.values(this.states)) {
            state.off(NotificationStateEvents.Update, this.onRoomNotificationStateUpdate);
        }
        this.states = {};
    }

    private onRoomNotificationStateUpdate = (): void => {
        this.calculateTotalState();
    };

    private calculateTotalState = throttle(
        (): void => {
            const snapshot = this.snapshot();

            this._level = NotificationLevel.None;
            const unread = new Set<string>();
            for (const state of Object.values(this.states)) {
                // We ignore unreads in LowPriority rooms, see https://github.com/vector-im/element-web/issues/16836
                if (state.isLowPriorityActivity) continue;

                // Telemat: the chats with unread messages are counted, not the messages, like in Telemat for Android,
                // and a chat that doesn't notify, e.g. a muted one, puts no dot on its tab. A person with several chats
                // is one row, and counts once.
                if (state.level <= NotificationLevel.Activity) continue;

                unread.add(people.keyOf(state.room));
                this._level = Math.max(this.level, state.level);
            }

            this._count = unread.size;

            // finally, publish an update if needed
            this.emitIfUpdated(snapshot);
        },
        100,
        { leading: false, trailing: true },
    );
}
