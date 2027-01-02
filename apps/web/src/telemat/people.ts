/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    EventType,
    KnownMembership,
    type MatrixClient,
    type MatrixEvent,
    type Room,
    RoomEvent,
    RoomStateEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";

import { DefaultTagID } from "../stores/room-list-v3/skip-list/tag";
import DMRoomMap from "../utils/DMRoomMap";
import { chatNames } from "./chatNames";
import { lastActivity } from "./lastActivity";
import { likeness } from "./personMatch";
import { bridgedDmPhone, isBridgedDmTopic } from "./nativeChats";

/**
 * Which one-to-one chats are with the same person, on several messengers. Those with the same phone number are found
 * by themselves; the user puts others together, or takes chats apart, which wins. What the user said is in the
 * account data, so Telemat for Android and every device have the same (telemat-server docs/FORMAT.md).
 */
export const PEOPLE_TYPE = "app.telemat.people";
export const PEOPLE_UPDATE_EVENT = "telemat.people_update";
/** The user changed which chats a person has, with one of them, for the list to show their row. */
export const PERSON_CHANGED_EVENT = "telemat.person_changed";

export interface StoredPeople {
    /** People put together by hand, by their chats. */
    people?: { rooms: string[] }[];
    /** Pairs of chats that aren't with the same person, whatever their phone numbers say. */
    separate?: [string, string][];
}

/** A bridge's own user, not a person. */
const BRIDGE_BOT = /^@(?:own[0-9a-f]{10}_)?(?:telegram|whatsapp|signal|instagram|messenger)bot:/;

type PeopleEventHandlerMap = {
    [PEOPLE_UPDATE_EVENT]: () => void;
    [PERSON_CHANGED_EVENT]: (chat: Room) => void;
};

class People extends TypedEventEmitter<keyof PeopleEventHandlerMap, PeopleEventHandlerMap> {
    private client?: MatrixClient;
    /** The chats of each chat's person, for those who have several; undefined until worked out again. */
    private groups?: Map<string, Set<string>>;

    public start(client: MatrixClient): void {
        this.client?.off(ClientEvent.AccountData, this.onAccountData);
        this.client?.off(ClientEvent.Room, this.changed);
        this.client?.off(RoomEvent.MyMembership, this.changed);
        this.client?.off(RoomStateEvent.Events, this.onState);
        this.client = client;
        client.on(ClientEvent.AccountData, this.onAccountData);
        client.on(ClientEvent.Room, this.changed);
        client.on(RoomEvent.MyMembership, this.changed);
        client.on(RoomStateEvent.Events, this.onState);
        this.changed();
        this.emit(PEOPLE_UPDATE_EVENT);
    }

    /** The chats with the chat's person, this one among them, the newest first. */
    public chatsOf(room: Room): Room[] {
        const ids = this.allGroups().get(room.roomId);
        if (!ids) return [room];
        return [...ids]
            .map((id) => this.client!.getRoom(id))
            .filter((chat): chat is Room => !!chat)
            .sort((a, b) => lastActivity(b) - lastActivity(a));
    }

    /** The same for all the chats with a person, to count them once. */
    public keyOf(room: Room): string {
        const ids = this.allGroups().get(room.roomId);
        return ids ? ids.values().next().value! : room.roomId;
    }

    /** Those of {@link chatsOf} that are in the same place: with it in the archive, or outside. */
    public chatsBeside(room: Room): Room[] {
        const isArchived = (chat: Room): boolean => !!chat.tags[DefaultTagID.LowPriority];
        return this.chatsOf(room).filter((chat) => isArchived(chat) === isArchived(room));
    }

    /**
     * The other people, by their chats, for the user to say who is the same person: those with a similar name, the
     * most alike first, then the rest, the newest first.
     */
    public candidatesFor(room: Room): { likely: Room[][]; others: Room[][] } {
        const own = this.chatsOf(room);
        const seen = new Set(own);
        const likely: { chats: Room[]; score: number }[] = [];
        const others: Room[][] = [];
        for (const chat of this.oneToOneChats().sort((a, b) => lastActivity(b) - lastActivity(a))) {
            if (seen.has(chat)) continue;
            const chats = this.chatsOf(chat);
            chats.forEach((chat) => seen.add(chat));
            const score = Math.max(...chats.flatMap((a) => own.map((b) => likeness(a.name, b.name))));
            if (score > 0) likely.push({ chats, score });
            else others.push(chats);
        }
        return { likely: likely.sort((a, b) => b.score - a.score).map(({ chats }) => chats), others };
    }

    /** The chat's person has these chats and no others; those it had before are each on their own. Gives a way back. */
    public async setChats(room: Room, chats: Room[]): Promise<() => Promise<void>> {
        const before = this.stored();
        const had = this.chatsOf(room).map((chat) => chat.roomId);
        await this.save(withChats(before, had, [room.roomId, ...chats.map((chat) => chat.roomId)]));
        this.emit(PERSON_CHANGED_EVENT, room);
        return () => this.restore(before);
    }

    private restore({ people, separate }: StoredPeople): Promise<void> {
        return this.save({ ...this.stored(), people: people ?? [], separate: separate ?? [] });
    }

    private async save(content: StoredPeople): Promise<void> {
        await this.client!.setAccountData(PEOPLE_TYPE as never, content as never);
    }

    private stored(): StoredPeople {
        return (this.client?.getAccountData(PEOPLE_TYPE as never)?.getContent() as StoredPeople) ?? {};
    }

    private changed = (): void => {
        this.groups = undefined;
    };

    private onAccountData = (event: MatrixEvent): void => {
        const type = event.getType() as string;
        if (type !== PEOPLE_TYPE && type !== EventType.Direct) return;
        this.changed();
        if (type === PEOPLE_TYPE) this.emit(PEOPLE_UPDATE_EVENT);
    };

    private onState = (event: MatrixEvent): void => {
        if (event.getType() === EventType.RoomTopic) this.changed();
    };

    private oneToOneChats(): Room[] {
        return (this.client?.getRooms() ?? []).filter(
            (room) => room.getMyMembership() === KnownMembership.Join && !room.isSpaceRoom() && isOneToOne(room),
        );
    }

    private allGroups(): Map<string, Set<string>> {
        this.groups ??= groupChats(
            this.oneToOneChats().map((room) => ({ id: room.roomId, phone: bridgedDmPhone(topicOf(room)) })),
            this.stored(),
        );
        return this.groups;
    }
}

export const people = new People();

const UNFOLDED_KEY = "telemat_unfolded_people";

/** The people whose chats are all listed on this device, rather than the newest only, by those chats. */
class UnfoldedPeople {
    private ids?: Set<string>;

    private get all(): Set<string> {
        if (!this.ids) {
            try {
                this.ids = new Set(JSON.parse(localStorage.getItem(UNFOLDED_KEY) ?? "[]"));
            } catch {
                this.ids = new Set();
            }
        }
        return this.ids;
    }

    public has(chats: Room[]): boolean {
        return chats.some((chat) => this.all.has(chat.roomId));
    }

    public toggle(chats: Room[]): void {
        const wasUnfolded = this.has(chats);
        for (const { roomId } of chats) {
            if (wasUnfolded) this.all.delete(roomId);
            else this.all.add(roomId);
        }
        localStorage.setItem(UNFOLDED_KEY, JSON.stringify([...this.all]));
    }
}

export const unfoldedPeople = new UnfoldedPeople();

/** Whether the chat is with one person, who can have others. */
export function isOneToOne(room: Room): boolean {
    const partner = DMRoomMap.shared()?.getUserIdForRoomId(room.roomId);
    return partner ? !BRIDGE_BOT.test(partner) : isBridgedDmTopic(topicOf(room));
}

/** The person's name: the user's own, or a chat's, unless it's only a phone number and another chat knows better. */
export function personName(chats: Room[]): string {
    const own = chats.map((chat) => chatNames.of(chat)).find(Boolean);
    if (own) return own;
    // In an order that doesn't change with each message.
    const inOrder = [...chats].sort((a, b) => (a.roomId < b.roomId ? -1 : 1));
    return (inOrder.find((chat) => /\p{L}/u.test(chat.name)) ?? inOrder[0]).name;
}

function topicOf(room: Room): string | undefined {
    return room.currentState.getStateEvents(EventType.RoomTopic, "")?.getContent().topic;
}

/** What's stored once the chats in `now` are with one person, and those of `had` that aren't are with others. */
export function withChats(
    { people = [], separate = [], ...rest }: StoredPeople,
    had: string[],
    now: string[],
): StoredPeople {
    const together = [...new Set(now)];
    const apart = had.filter((id) => !together.includes(id));
    const changed = new Set([...together, ...apart]);
    return {
        ...rest,
        // Chats left since stay out; the rest are told by hand, so a changed phone number doesn't take them apart.
        people: [
            ...people.filter(({ rooms }) => !rooms.some((id) => changed.has(id))),
            ...(together.length > 1 ? [{ rooms: together }] : []),
        ],
        separate: [
            ...separate.filter(([a, b]) => !(changed.has(a) && changed.has(b))),
            ...apart.flatMap((a, i) => [...together, ...apart.slice(i + 1)].map((b): [string, string] => [a, b])),
        ],
    };
}

/** Puts the chats of each person together: first as the user said, then by phone number. */
export function groupChats(
    chats: { id: string; phone?: string }[],
    { people = [], separate = [] }: StoredPeople,
): Map<string, Set<string>> {
    const groupOf = new Map<string, Set<string>>(chats.map(({ id }) => [id, new Set([id])]));
    const isApart = (a: Set<string>, b: Set<string>): boolean =>
        separate.some(([x, y]) => (a.has(x) && b.has(y)) || (a.has(y) && b.has(x)));
    const unite = (a: string, b: string, isByHand: boolean): void => {
        const into = groupOf.get(a);
        const from = groupOf.get(b);
        if (!into || !from || into === from || (!isByHand && isApart(into, from))) return;
        for (const id of from) {
            into.add(id);
            groupOf.set(id, into);
        }
    };
    for (const person of people) {
        const known = person.rooms.filter((id) => groupOf.has(id));
        known.slice(1).forEach((id) => unite(known[0], id, true));
    }
    const byPhone = new Map<string, string[]>();
    for (const { id, phone } of chats) if (phone) byPhone.set(phone, [...(byPhone.get(phone) ?? []), id]);
    // Each with each, as the first two may be apart while the third belongs to one of them.
    for (const ids of byPhone.values()) ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => unite(a, b, false)));
    for (const [id, group] of groupOf) if (group.size < 2) groupOf.delete(id);
    return groupOf;
}
