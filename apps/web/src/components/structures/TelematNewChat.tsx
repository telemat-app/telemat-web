/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { chatNames } from "../../telemat/chatNames";
import React, { type JSX, useEffect, useMemo, useState } from "react";
import { type Room, KnownMembership } from "matrix-js-sdk/src/matrix";
import { SaveIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import dis from "../../dispatcher/dispatcher";
import Modal from "../../Modal";
import ErrorDialog from "../views/dialogs/ErrorDialog";
import { Action } from "../../dispatcher/actions";
import { type ViewRoomPayload } from "../../dispatcher/payloads/ViewRoomPayload";
import {
    type Contact,
    type GroupType,
    createDm,
    createGroup,
    getContacts,
    getGroupTypes,
    getLogins,
    getBridges,
    roomBridge,
    searchUsers,
} from "../../telemat/bridgeLogin";
import { getLastTimestamp } from "../../stores/room-list-v3/skip-list/sorters/utils/getLastTimestamp";
import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { mediaFromMxc } from "../../customisations/Media";
import { DirectoryMember, startDmOnFirstMessage } from "../../utils/direct-messages";
import DMRoomMap from "../../utils/DMRoomMap";
import { openSavedMessages, SAVED_MESSAGES_NAME, savedMessagesRoom } from "../../telemat/savedMessages";

type Network = { bridge: string; name: string };
const MATRIX: Network = { bridge: "matrix", name: "Matrix" };
// Every messenger at once: the frequent people and the existing chats, wherever they are.
const ALL: Network = { bridge: "all", name: "All" };
const FREQUENT_COUNT = 12;
const SEARCH_DELAY_MS = 300;
// The bridges' bots, e.g. @whatsappbot:server, in the rooms of the chats they bridge.
const BRIDGE_BOT = /^@(?:own[0-9a-f]{10}_)?[a-z]+bot:/;

/** Lowercase and without accents, to match names like a messenger's search. */
function searchable(text: string): string {
    return text
        .normalize("NFD")
        .replace(/\p{Mn}+/gu, "")
        .toLowerCase();
}

/** Whether every typed word is in the name, also inside a word, whatever the case and the accents. */
/** A full Matrix user ID, like @someone:example.org. */
const MATRIX_ID = /^@[^:\s]+:[^\s]+$/;

export function matchesQuery(name: string, query: string): boolean {
    const target = searchable(name);
    return searchable(query)
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => target.includes(word));
}

/** The messenger of a chat, from its m.bridge state; Matrix for one that isn't bridged. */
function chatNetwork(room: Room): Network {
    const bridge = room.currentState.getStateEvents("m.bridge")[0]?.getContent();
    return roomBridge(bridge?.protocol, bridge?.bridgebot) ?? MATRIX;
}

/** The user's chats, most recent first, with their messenger: private ones only when [privateOnly]. */
function useChats(privateOnly: boolean): { room: Room; network: Network }[] {
    const client = useMatrixClientContext();
    return useMemo(() => {
        const userId = client.getSafeUserId();
        return client
            .getVisibleRooms()
            .filter((room) => !room.isSpaceRoom() && room.getMyMembership() === KnownMembership.Join)
            .filter(
                (room) =>
                    !privateOnly ||
                    !!DMRoomMap.shared().getUserIdForRoomId(room.roomId) ||
                    room.getJoinedMemberCount() <= 3,
            )
            .sort((a, b) => getLastTimestamp(b, userId) - getLastTimestamp(a, userId))
            .map((room) => ({ room, network: chatNetwork(room) }));
    }, [client, privateOnly]);
}

// The protocol each bridge names itself with in its rooms' m.bridge state, for its logo.
const PROTOCOL_BY_BRIDGE: Record<string, string> = {
    telegram: "telegram",
    whatsapp: "whatsapp",
    instagram: "instagramgo",
    messenger: "facebookgo",
    signal: "signal",
};

/** Which messengers have an account connected, once the bridges answered. */
export function useConnectedNetworks(): Network[] | null {
    const [connected, setConnected] = useState<Network[] | null>(null);
    useEffect(() => {
        let cancelled = false;
        void getBridges()
            .then((bridges) =>
                Promise.all(
                    bridges.map((network) =>
                        getLogins(network.bridge).then(
                            (logins) => (logins.length > 0 ? network : null),
                            () => null,
                        ),
                    ),
                ),
            )
            .then((result) => {
                if (!cancelled) setConnected(result.filter((n): n is Network => n !== null));
            });
        return () => {
            cancelled = true;
        };
    }, []);
    return connected;
}

/** The logos of the messengers, from the m.bridge state of their chats. */
function useNetworkLogos(): Record<string, string> {
    const client = useMatrixClientContext();
    return useMemo(() => {
        const logos: Record<string, string> = {};
        for (const room of client.getVisibleRooms()) {
            const protocol = room.currentState.getStateEvents("m.bridge")[0]?.getContent()?.protocol;
            if (!protocol?.id || logos[protocol.id] || typeof protocol.avatar_url !== "string") continue;
            const url = mediaFromMxc(protocol.avatar_url).getSquareThumbnailHttp(40);
            if (url) logos[protocol.id] = url;
        }
        return logos;
    }, [client]);
}

function viewRoom(roomId: string): void {
    dis.dispatch<ViewRoomPayload>({
        action: Action.ViewRoom,
        room_id: roomId,
        metricsTrigger: undefined,
    });
}

function avatarOf(mxc: string | undefined): string | undefined {
    return mxc ? (mediaFromMxc(mxc).getSquareThumbnailHttp(64) ?? undefined) : undefined;
}

interface Props {
    /** A new group rather than a chat with one person. */
    group: boolean;
    onGroupChange: (group: boolean) => void;
    /** What to search for at first. */
    initialText?: string;
    /** Whether to offer a new group below the people, where nothing else does. */
    groupButton?: boolean;
    /** Called once a chat or a group is opened. */
    onOpened?: () => void;
}

/**
 * A new chat, or a new group, on any of the connected messengers or on Matrix, like in Telemat for Android: the
 * messenger, then the people, found as the user types.
 */
export function NewChat({ group, onGroupChange, initialText, groupButton, onOpened }: Props): JSX.Element {
    const connected = useConnectedNetworks();
    const logos = useNetworkLogos();
    const networks = useMemo(
        () => (group ? [...(connected ?? []), MATRIX] : [ALL, ...(connected ?? []), MATRIX]),
        [connected, group],
    );
    const [chosen, setChosen] = useState<Network | null>(null);
    // A group is made on one messenger: the first one connected, until another is picked.
    const selected = chosen && networks.some((n) => n.bridge === chosen.bridge) ? chosen : networks[0];

    return (
        <div className="mx_TelematHome_newChat">
            <span className="mx_TelematHome_cardTitle">
                {group && (
                    <button
                        type="button"
                        className="mx_TelematHome_back"
                        aria-label="Back to new chat"
                        onClick={() => onGroupChange(false)}
                    >
                        ‹
                    </button>
                )}
                {group ? "New group" : "New chat"}
            </span>
            <div className="mx_TelematHome_networks" role="tablist">
                {networks.map((network) => (
                    <button
                        type="button"
                        key={network.bridge}
                        role="tab"
                        aria-selected={network.bridge === selected.bridge}
                        className={
                            "mx_TelematHome_network" +
                            (network.bridge === selected.bridge ? " mx_TelematHome_network_selected" : "")
                        }
                        onClick={() => setChosen(network)}
                    >
                        {network.bridge === ALL.bridge ? null : logos[
                              PROTOCOL_BY_BRIDGE[network.bridge.replace("own-", "")]
                          ] ? (
                            <img src={logos[PROTOCOL_BY_BRIDGE[network.bridge.replace("own-", "")]]} alt="" />
                        ) : network.bridge === MATRIX.bridge ? (
                            <span className="mx_TelematHome_networkMark">[m]</span>
                        ) : null}
                        {network.name}
                    </button>
                ))}
            </div>
            {!group ? (
                <PeoplePicker key={selected.bridge} network={selected} initialText={initialText} onOpened={onOpened} />
            ) : selected.bridge === MATRIX.bridge ? (
                <div className="mx_TelematHome_picker">
                    <span className="mx_TelematHome_personDetail">A Matrix group, with people from Matrix.</span>
                    <button
                        type="button"
                        className="mx_TelematHome_button mx_TelematHome_button_primary"
                        onClick={() => {
                            dis.dispatch({ action: Action.CreateRoom });
                            onOpened?.();
                        }}
                    >
                        Create a Matrix room
                    </button>
                </div>
            ) : (
                <GroupPicker key={selected.bridge} network={selected} onOpened={onOpened} />
            )}
            {!group && <SavedMessagesButton onOpened={onOpened} />}
            {groupButton && !group && (
                <button type="button" className="mx_TelematHome_person" onClick={() => onGroupChange(true)}>
                    <span className="mx_TelematHome_personInitial">+</span>
                    <span className="mx_TelematHome_personText">
                        <span className="mx_TelematHome_personName">New group</span>
                    </span>
                </button>
            )}
        </div>
    );
}

/** The user's own chat, like Telegram's "Saved messages". */
function SavedMessagesButton({ onOpened }: { onOpened?: () => void }): JSX.Element {
    const client = useMatrixClientContext();
    return (
        <button
            type="button"
            className="mx_TelematHome_person"
            onClick={() => {
                void openSavedMessages(client);
                onOpened?.();
            }}
        >
            <span className="mx_TelematHome_personInitial">
                <SaveIcon width="20px" height="20px" />
            </span>
            <span className="mx_TelematHome_personText">
                <span className="mx_TelematHome_personName">{SAVED_MESSAGES_NAME}</span>
                <span className="mx_TelematHome_personDetail">Notes and things to keep, for you only</span>
            </span>
        </button>
    );
}

interface Person {
    key: string;
    name: string;
    detail?: string;
    avatarUrl?: string;
    open: () => Promise<string | null | undefined>;
}

/**
 * Finds someone to write to on a messenger as the user types, like search: the messenger's contacts and its search,
 * through the bridge, or Matrix's user directory; whatever was typed can also be started with directly.
 */
function PeoplePicker({
    network,
    initialText,
    onOpened,
}: {
    network: Network;
    initialText?: string;
    onOpened?: () => void;
}): JSX.Element {
    const client = useMatrixClientContext();
    const [query, setQuery] = useState(initialText ?? "");
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [found, setFound] = useState<Person[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const isAll = network.bridge === ALL.bridge;
    const isMatrix = network.bridge === MATRIX.bridge;
    const isBridged = !isAll && !isMatrix;
    const privateChats = useChats(true);
    const allChats = useChats(false);
    const inNetwork = (chat: { network: Network }): boolean => isAll || chat.network.bridge === network.bridge;
    const fromChat = ({ room, network: chatNetwork }: { room: Room; network: Network }): Person => ({
        key: room.roomId,
        name: room.name,
        detail: isAll ? chatNetwork.name : undefined,
        avatarUrl: room.getAvatarUrl(client.getHomeserverUrl(), 64, 64, "crop") ?? undefined,
        open: async () => room.roomId,
    });

    useEffect(() => {
        if (isBridged) getContacts(network.bridge).then(setContacts, () => setContacts([]));
    }, [network.bridge, isBridged]);

    const fromContact = (contact: Contact): Person => ({
        key: contact.id,
        name: contact.name || contact.identifiers?.[0] || contact.id,
        detail: contact.identifiers?.find((i) => i !== contact.name),
        avatarUrl: avatarOf(contact.avatar_url),
        open: async () => contact.dm_room_mxid ?? createDm(network.bridge, contact.identifiers?.[0] ?? contact.id),
    });

    // The messenger's or Matrix's search, a moment after the user stops typing.
    useEffect(() => {
        const term = query.trim();
        if (term.length < 2) {
            setFound([]);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(() => {
            const search = !isBridged
                ? client.searchUserDirectory({ term, limit: 10 }).then((r) =>
                      r.results.map((user): Person => ({
                          key: user.user_id,
                          name: user.display_name || user.user_id,
                          detail: user.user_id,
                          avatarUrl: avatarOf(user.avatar_url),
                          open: async () =>
                              DMRoomMap.shared().getDMRoomsForUserId(user.user_id)[0] ??
                              startDmOnFirstMessage(client, [new DirectoryMember(user)]),
                      })),
                  )
                : searchUsers(network.bridge, term).then((results) => results.map(fromContact));
            search.then(
                (people) => !cancelled && setFound(people),
                () => !cancelled && setFound([]),
            );
        }, SEARCH_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query, network.bridge, isMatrix, client]);

    const people = useMemo(() => {
        const term = query.trim();
        // Before anything is typed: the frequent people, i.e. the recent private chats, on this messenger or all.
        // Saved messages has its own button below.
        if (!term) {
            const saved = savedMessagesRoom(client);
            return privateChats
                .filter((chat) => inNetwork(chat) && chat.room !== saved)
                .slice(0, FREQUENT_COUNT)
                .map(fromChat);
        }
        const chats = allChats
            .filter(
                (chat) =>
                    inNetwork(chat) &&
                    (matchesQuery(chat.room.name, term) || matchesQuery(chatNames.realNameOf(chat.room), term)),
            )
            .slice(0, 20)
            .map(fromChat);
        const known = new Set(chats.map((p) => p.key));
        const matching = contacts
            .filter((c) => matchesQuery(c.name ?? "", term) || (c.identifiers ?? []).some((i) => matchesQuery(i, term)))
            .slice(0, 20)
            .map(fromContact)
            .filter((p) => !known.has(p.key));
        const seen = new Set([...known, ...matching.map((p) => p.key)]);
        const results = [...chats, ...matching, ...found.filter((p) => !seen.has(p.key))];
        // A full Matrix ID: the directory leaves out people it doesn't know, so offer it directly. The user's own ID is
        // the Saved messages button below.
        if (!isBridged && MATRIX_ID.test(term) && term !== client.getUserId() && !results.some((p) => p.key === term)) {
            results.unshift({
                key: term,
                name: term,
                detail: "Start a chat",
                open: async () =>
                    DMRoomMap.shared().getDMRoomsForUserId(term)[0] ??
                    startDmOnFirstMessage(client, [new DirectoryMember({ user_id: term })]),
            });
        }
        return results;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contacts, found, query, privateChats, allChats, network.bridge, client]);

    const open = (person: Person): void => {
        setBusy(true);
        setError(null);
        person.open().then(
            (roomId) => {
                setBusy(false);
                if (roomId) {
                    viewRoom(roomId);
                    onOpened?.();
                } else setError("The chat couldn't be opened.");
            },
            (e) => {
                setBusy(false);
                setError(e.message);
            },
        );
    };

    const typed = query.trim();
    const placeholder = isAll
        ? "Name, @username or phone number"
        : isMatrix
          ? "Name or @user:server"
          : network.bridge.endsWith("telegram")
            ? "Name, @username or phone number"
            : network.bridge.endsWith("whatsapp") || network.bridge === "signal"
              ? "Name or phone number, with the country code"
              : "Name or username";

    return (
        <div className="mx_TelematHome_picker">
            <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key !== "Enter" || !typed) return;
                    if (typed === client.getUserId()) {
                        void openSavedMessages(client);
                        onOpened?.();
                    } else if (people[0]) open(people[0]);
                }}
                placeholder={placeholder}
                disabled={busy}
            />
            {error && <span className="mx_TelematHome_error">{error}</span>}
            {!typed && people.length > 0 && <span className="mx_TelematHome_cardTitle">Frequent</span>}
            <div className="mx_TelematHome_people">
                {people.map((person) => (
                    <PersonButton key={person.key} person={person} disabled={busy} onClick={() => open(person)} />
                ))}
                {typed && isBridged && (
                    <button
                        type="button"
                        className="mx_TelematHome_person"
                        disabled={busy}
                        onClick={() =>
                            open({
                                key: typed,
                                name: typed,
                                open: () => createDm(network.bridge, typed),
                            })
                        }
                    >
                        <span className="mx_TelematHome_personInitial">+</span>
                        <span className="mx_TelematHome_personText">
                            <span className="mx_TelematHome_personName">Start a chat with {typed}</span>
                        </span>
                    </button>
                )}
                {busy && <span className="mx_TelematHome_personDetail">Opening the chat…</span>}
            </div>
        </div>
    );
}

function PersonButton({
    person,
    disabled,
    selected,
    onClick,
}: {
    person: Pick<Person, "name" | "detail" | "avatarUrl">;
    disabled?: boolean;
    selected?: boolean;
    onClick: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            className={"mx_TelematHome_person" + (selected ? " mx_TelematHome_person_selected" : "")}
            disabled={disabled}
            aria-pressed={selected}
            onClick={onClick}
        >
            {person.avatarUrl ? (
                <img src={person.avatarUrl} alt="" />
            ) : (
                <span className="mx_TelematHome_personInitial">{person.name.charAt(0).toUpperCase()}</span>
            )}
            <span className="mx_TelematHome_personText">
                <span className="mx_TelematHome_personName">{person.name}</span>
                {person.detail && <span className="mx_TelematHome_personDetail">{person.detail}</span>}
            </span>
            {selected !== undefined && <span className="mx_TelematHome_check">{selected ? "✓" : ""}</span>}
        </button>
    );
}

/** Someone to add to a new group: [participant] is their ID on the messenger, or their Matrix user of the bridge. */
interface Member {
    key: string;
    name: string;
    detail?: string;
    avatarUrl?: string;
    participant: string;
}

/** The person on the other side of a private bridged chat: its one member that's neither the user nor the bot. */
function otherPerson(room: Room, userId: string): string | undefined {
    const others = room
        .getJoinedMembers()
        .map((m) => m.userId)
        .filter((id) => id !== userId && !BRIDGE_BOT.test(id));
    return others.length === 1 ? others[0] : undefined;
}

/**
 * A new group on a messenger, made there by the bridge: the people to add, picked from the recent private chats, the
 * contacts and the messenger's search, then its name, for the messengers whose groups have one.
 */
function GroupPicker({ network, onOpened }: { network: Network; onOpened?: () => void }): JSX.Element {
    const client = useMatrixClientContext();
    const [groupType, setGroupType] = useState<[string, GroupType] | null | undefined>(undefined);
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [found, setFound] = useState<Contact[]>([]);
    const [query, setQuery] = useState("");
    const [members, setMembers] = useState<Member[]>([]);
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const privateChats = useChats(true);

    useEffect(() => {
        getGroupTypes(network.bridge).then(
            (types) => setGroupType(Object.entries(types)[0] ?? null),
            () => setGroupType(null),
        );
        getContacts(network.bridge).then(setContacts, () => setContacts([]));
    }, [network.bridge]);

    useEffect(() => {
        const term = query.trim();
        if (term.length < 2) {
            setFound([]);
            return;
        }
        let cancelled = false;
        const timer = setTimeout(() => {
            searchUsers(network.bridge, term).then(
                (results) => !cancelled && setFound(results),
                () => !cancelled && setFound([]),
            );
        }, SEARCH_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, network.bridge]);

    const fromContact = (contact: Contact): Member => ({
        // A contact with a chat is the same person as that chat.
        key: contact.dm_room_mxid ?? contact.id,
        name: contact.name || contact.identifiers?.[0] || contact.id,
        detail: contact.identifiers?.find((i) => i !== contact.name),
        avatarUrl: avatarOf(contact.avatar_url),
        participant: contact.id,
    });

    const candidates = useMemo(() => {
        const userId = client.getSafeUserId();
        const term = query.trim();
        const chats = privateChats
            .filter((chat) => chat.network.bridge === network.bridge && (!term || matchesQuery(chat.room.name, term)))
            .flatMap(({ room }): Member[] => {
                const participant = otherPerson(room, userId);
                return participant
                    ? [
                          {
                              key: room.roomId,
                              name: room.name,
                              avatarUrl: room.getAvatarUrl(client.getHomeserverUrl(), 64, 64, "crop") ?? undefined,
                              participant,
                          },
                      ]
                    : [];
            });
        const matching = contacts.filter(
            (c) =>
                !term || matchesQuery(c.name ?? "", term) || (c.identifiers ?? []).some((i) => matchesQuery(i, term)),
        );
        const seen = new Set<string>();
        return [...chats, ...matching.map(fromContact), ...found.map(fromContact)]
            .filter((m) => !seen.has(m.key) && !!seen.add(m.key))
            .slice(0, term ? 40 : 60);
    }, [client, privateChats, contacts, found, query, network.bridge]);

    const toggle = (member: Member): void =>
        setMembers((current) =>
            current.some((m) => m.key === member.key)
                ? current.filter((m) => m.key !== member.key)
                : [...current, member],
        );

    if (groupType === undefined) return <span className="mx_TelematHome_personDetail">Loading…</span>;
    if (groupType === null) {
        return <span className="mx_TelematHome_error">Groups can't be created on {network.name} from Telemat.</span>;
    }
    const [type, spec] = groupType;
    const minPeople = spec.participants?.min_length ?? 1;
    const maxPeople = spec.participants?.max_length;
    const takesName = spec.name?.allowed ?? false;
    const needsName = takesName && !!spec.name?.required;
    const missing =
        members.length < minPeople
            ? `Pick at least ${minPeople} ${minPeople === 1 ? "person" : "people"}`
            : maxPeople && members.length > maxPeople
              ? `A group can have at most ${maxPeople} people besides you`
              : needsName && !name.trim()
                ? "Give the group a name"
                : null;

    const create = (): void => {
        setBusy(true);
        setError(null);
        createGroup(
            network.bridge,
            type,
            members.map((m) => m.participant),
            takesName ? name.trim() || undefined : undefined,
        ).then(
            (result) => {
                setBusy(false);
                viewRoom(result.mxid);
                onOpened?.();
                const failed = Object.keys(result.failed_participants ?? {});
                if (failed.length) {
                    Modal.createDialog(ErrorDialog, {
                        title: "Not everyone was added",
                        description: `${network.name} didn't let ${
                            failed.length === 1 ? "one person" : `${failed.length} people`
                        } be added to the group; they were sent an invite where ${network.name} allows it.`,
                    });
                }
            },
            (e) => {
                setBusy(false);
                setError(e.message);
            },
        );
    };

    return (
        <div className="mx_TelematHome_picker">
            {members.length > 0 && (
                <div className="mx_TelematHome_members">
                    {members.map((m) => (
                        <button
                            type="button"
                            key={m.key}
                            className="mx_TelematHome_member"
                            onClick={() => toggle(m)}
                            aria-label={`Remove ${m.name}`}
                        >
                            {m.name} ×
                        </button>
                    ))}
                </div>
            )}
            <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Add people from ${network.name}`}
                disabled={busy}
            />
            <div className="mx_TelematHome_people">
                {candidates.map((member) => (
                    <PersonButton
                        key={member.key}
                        person={member}
                        disabled={busy}
                        selected={members.some((m) => m.key === member.key)}
                        onClick={() => toggle(member)}
                    />
                ))}
                {query.trim() && candidates.length === 0 && (
                    <span className="mx_TelematHome_personDetail">No one found on {network.name}</span>
                )}
            </div>
            {takesName && (
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={needsName ? "Group name" : "Group name (optional)"}
                    maxLength={spec.name?.max_length}
                    disabled={busy}
                />
            )}
            {error && <span className="mx_TelematHome_error">{error}</span>}
            <div className="mx_TelematHome_newChatButtons">
                {missing && <span className="mx_TelematHome_personDetail">{missing}</span>}
                <button
                    type="button"
                    className="mx_TelematHome_button mx_TelematHome_button_primary"
                    disabled={busy || !!missing}
                    aria-disabled={busy || !!missing}
                    onClick={create}
                >
                    {busy ? "Creating…" : `Create on ${network.name}`}
                </button>
            </div>
        </div>
    );
}
