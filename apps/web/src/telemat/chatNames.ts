/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { ClientEvent, EventType, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { people } from "./people";
import { changeTelematSettings, type TelematSettings } from "./settings";

/**
 * The user's own names for chats, e.g. "Mum" for whatever her messenger calls her. They're in Telemat's settings, so
 * every device has them, and nobody else sees them. Everything that shows a chat's name gets it from the js-sdk, which
 * asks here first.
 */
class ChatNames {
    private client?: MatrixClient;
    private names: Record<string, string> = {};
    /** While the chat's name without the user's own is wanted. */
    private isAskingForReal = false;

    public start(client: MatrixClient): void {
        this.client?.off(ClientEvent.AccountData, this.onAccountData);
        this.client = client;
        this.names = {};
        const generate = client.roomNameGenerator;
        client.roomNameGenerator = (roomId, state) =>
            (!this.isAskingForReal && this.names[roomId]) || (generate?.(roomId, state) ?? null);
        client.on(ClientEvent.AccountData, this.onAccountData);
        this.update(client.getAccountData("app.telemat.settings" as never)?.getContent());
    }

    /** The user's own name for a chat. */
    public of(room: Room): string | undefined {
        return this.names[room.roomId];
    }

    /** What the chat is called without one. */
    public realNameOf(room: Room): string {
        const name = room.currentState.getStateEvents(EventType.RoomName, "")?.getContent().name;
        if (name && typeof name === "string") return name;
        this.isAskingForReal = true;
        try {
            return room.getDefaultRoomName(room.myUserId);
        } finally {
            this.isAskingForReal = false;
        }
    }

    /** Names a chat, or all those with its person; an empty name takes it away. Gives a way back. */
    public async set(room: Room, name: string): Promise<() => Promise<void>> {
        const ids = people.chatsOf(room).map(({ roomId }) => roomId);
        const before = { ...this.names };
        const own = name.trim();
        await this.save(Object.fromEntries(ids.map((id) => [id, own])));
        return () => this.save(Object.fromEntries(ids.map((id) => [id, before[id] ?? ""])));
    }

    private async save(changes: Record<string, string>): Promise<void> {
        await changeTelematSettings((settings) => {
            const names = Object.entries({ ...settings.chat_names, ...changes }).filter(([, name]) => name);
            return { ...settings, chat_names: Object.fromEntries(names) };
        });
    }

    private onAccountData = (event: MatrixEvent): void => {
        if ((event.getType() as string) === "app.telemat.settings") this.update(event.getContent());
    };

    private update(settings: TelematSettings | undefined): void {
        const before = this.names;
        this.names = { ...settings?.chat_names };
        for (const id of new Set([...Object.keys(before), ...Object.keys(this.names)])) {
            if (before[id] !== this.names[id]) this.client?.getRoom(id)?.recalculate();
        }
    }
}

export const chatNames = new ChatNames();
