/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useMemo, useState } from "react";
import { GroupIcon, LinkIcon, ExploreIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { AutoHideScrollbar } from "@element-hq/web-shared-components";

import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { UserTab } from "../views/dialogs/UserTab";
import AccessibleButton from "../views/elements/AccessibleButton";
import { type ViewRoomPayload } from "../../dispatcher/payloads/ViewRoomPayload";
import { type Contact, createDm, getContacts, getLogins, NETWORKS, roomBridge, searchUsers } from "../../telemat/bridgeLogin";
import { type Room, KnownMembership } from "matrix-js-sdk/src/matrix";
import { getLastTimestamp } from "../../stores/room-list-v3/skip-list/sorters/utils/getLastTimestamp";
import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { mediaFromMxc } from "../../customisations/Media";
import { DirectoryMember, startDmOnFirstMessage } from "../../utils/direct-messages";
import DMRoomMap from "../../utils/DMRoomMap";

type Network = { bridge: string; name: string };
const MATRIX: Network = { bridge: "matrix", name: "Matrix" };
// Every messenger at once: the frequent people and the existing chats, wherever they are.
const ALL: Network = { bridge: "all", name: "All" };
const FREQUENT_COUNT = 12;

/** Lowercase and without accents, to match names like a messenger's search. */
function searchable(text: string): string {
    return text.normalize("NFD").replace(/\p{Mn}+/gu, "").toLowerCase();
}

/** Whether every typed word is in the name, also inside a word, whatever the case and the accents. */
export function matchesQuery(name: string, query: string): boolean {
    const target = searchable(name);
    return searchable(query)
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => target.includes(word));
}

/** The messenger of a chat, from its m.bridge state; Matrix for one that isn't bridged. */
function chatNetwork(room: Room): Network {
    const protocol = room.currentState.getStateEvents("m.bridge")[0]?.getContent()?.protocol;
    return roomBridge(protocol) ?? MATRIX;
}

/** The user's chats, most recent first, with their messenger: private ones only when [privateOnly]. */
function useChats(privateOnly: boolean): { room: Room; network: Network }[] {
    const client = useMatrixClientContext();
    return useMemo(() => {
        const userId = client.getSafeUserId();
        return client
            .getVisibleRooms()
            .filter((room) => !room.isSpaceRoom() && room.getMyMembership() === KnownMembership.Join)
            .filter((room) => !privateOnly || !!DMRoomMap.shared().getUserIdForRoomId(room.roomId) || room.getJoinedMemberCount() <= 3)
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
function useConnectedNetworks(): Network[] | null {
    const [connected, setConnected] = useState<Network[] | null>(null);
    useEffect(() => {
        let cancelled = false;
        Promise.all(
            NETWORKS.map((network) =>
                getLogins(network.bridge).then(
                    (logins) => (logins.length > 0 ? network : null),
                    () => null,
                ),
            ),
        ).then((result) => {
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

/**
 * Telemat's home, shown when no chat is open: a new chat on any of the connected messengers or on Matrix, found by
 * name like in search, and the rest of what can be done from here.
 */
export default function TelematHome(): JSX.Element {
    const connected = useConnectedNetworks();
    const logos = useNetworkLogos();
    const networks = useMemo(() => [ALL, ...(connected ?? []), MATRIX], [connected]);
    const [selected, setSelected] = useState<Network>(ALL);

    return (
        <AutoHideScrollbar className="mx_AutoHideScrollbar mx_HomePage mx_TelematHome" as="main">
            <div className="mx_TelematHome_wrapper">
                <img className="mx_TelematHome_logo" src="/telemat/logo.svg" alt="" />
                <h1>Telemat</h1>
                <p className="mx_TelematHome_tagline">A Matrix client, with your other chats bridged in</p>

                <div className="mx_TelematHome_newChat">
                    <span className="mx_TelematHome_cardTitle">New chat</span>
                    <div className="mx_TelematHome_networks" role="tablist">
                        {networks.map((network) => (
                            <button
                                key={network.bridge}
                                role="tab"
                                aria-selected={network.bridge === selected.bridge}
                                className={
                                    "mx_TelematHome_network" +
                                    (network.bridge === selected.bridge ? " mx_TelematHome_network_selected" : "")
                                }
                                onClick={() => setSelected(network)}
                            >
                                {network.bridge === ALL.bridge ? null : logos[PROTOCOL_BY_BRIDGE[network.bridge]] ? (
                                    <img src={logos[PROTOCOL_BY_BRIDGE[network.bridge]]} alt="" />
                                ) : (
                                    <span className="mx_TelematHome_networkMark">[m]</span>
                                )}
                                {network.name}
                            </button>
                        ))}
                    </div>
                    <PeoplePicker key={selected.bridge} network={selected} />
                </div>

                <div className="mx_TelematHome_actions">
                    <HomeAction icon={<GroupIcon />} title="New group" onClick={() => dis.dispatch({ action: Action.CreateRoom })} />
                    <HomeAction
                        icon={<LinkIcon />}
                        title={connected?.length ? "Messengers" : "Connect your messengers"}
                        onClick={() => dis.dispatch({ action: Action.ViewUserSettings, initialTabId: UserTab.Accounts })}
                    />
                    <HomeAction
                        icon={<ExploreIcon />}
                        title="Public rooms"
                        onClick={() => dis.fire(Action.ViewRoomDirectory)}
                    />
                </div>
            </div>
        </AutoHideScrollbar>
    );
}

function HomeAction({ icon, title, onClick }: { icon: JSX.Element; title: string; onClick: () => void }): JSX.Element {
    return (
        <AccessibleButton className="mx_TelematHome_action" onClick={onClick}>
            <span className="mx_TelematHome_actionIcon">{icon}</span>
            <span className="mx_TelematHome_actionTitle">{title}</span>
        </AccessibleButton>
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
function PeoplePicker({ network }: { network: Network }): JSX.Element {
    const client = useMatrixClientContext();
    const [query, setQuery] = useState("");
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
        avatarUrl: contact.avatar_url ? (mediaFromMxc(contact.avatar_url).getSquareThumbnailHttp(64) ?? undefined) : undefined,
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
                      r.results.map(
                          (user): Person => ({
                              key: user.user_id,
                              name: user.display_name || user.user_id,
                              detail: user.user_id,
                              avatarUrl: user.avatar_url
                                  ? (mediaFromMxc(user.avatar_url).getSquareThumbnailHttp(64) ?? undefined)
                                  : undefined,
                              open: async () =>
                                  DMRoomMap.shared().getDMRoomsForUserId(user.user_id)[0] ??
                                  startDmOnFirstMessage(client, [new DirectoryMember(user)]),
                          }),
                      ),
                  )
                : searchUsers(network.bridge, term).then((results) => results.map(fromContact));
            search.then(
                (people) => !cancelled && setFound(people),
                () => !cancelled && setFound([]),
            );
        }, 300);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query, network.bridge, isMatrix, client]);

    const people = useMemo(() => {
        const term = query.trim();
        // Before anything is typed: the frequent people, i.e. the recent private chats, on this messenger or all.
        if (!term) return privateChats.filter(inNetwork).slice(0, FREQUENT_COUNT).map(fromChat);
        const chats = allChats.filter((chat) => inNetwork(chat) && matchesQuery(chat.room.name, term)).slice(0, 20).map(fromChat);
        const known = new Set(chats.map((p) => p.key));
        const matching = contacts
            .filter((c) => matchesQuery(c.name ?? "", term) || (c.identifiers ?? []).some((i) => matchesQuery(i, term)))
            .slice(0, 20)
            .map(fromContact)
            .filter((p) => !known.has(p.key));
        const seen = new Set([...known, ...matching.map((p) => p.key)]);
        return [...chats, ...matching, ...found.filter((p) => !seen.has(p.key))];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contacts, found, query, privateChats, allChats, network.bridge]);

    const open = (person: Person): void => {
        setBusy(true);
        setError(null);
        person.open().then(
            (roomId) => {
                setBusy(false);
                if (roomId) dis.dispatch<ViewRoomPayload>({ action: Action.ViewRoom, room_id: roomId, metricsTrigger: undefined });
                else setError("The chat couldn't be opened.");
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
        : network.bridge === "telegram"
          ? "Name, @username or phone number"
          : network.bridge === "whatsapp" || network.bridge === "signal"
            ? "Name or phone number, with the country code"
            : "Name or username";

    return (
        <div className="mx_TelematHome_picker">
            <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                disabled={busy}
            />
            {error && <span className="mx_TelematHome_error">{error}</span>}
            {!typed && people.length > 0 && <span className="mx_TelematHome_cardTitle">Frequent</span>}
            <div className="mx_TelematHome_people">
                {people.map((person) => (
                    <button key={person.key} className="mx_TelematHome_person" disabled={busy} onClick={() => open(person)}>
                        {person.avatarUrl ? (
                            <img src={person.avatarUrl} alt="" />
                        ) : (
                            <span className="mx_TelematHome_personInitial">{person.name.charAt(0).toUpperCase()}</span>
                        )}
                        <span className="mx_TelematHome_personText">
                            <span className="mx_TelematHome_personName">{person.name}</span>
                            {person.detail && <span className="mx_TelematHome_personDetail">{person.detail}</span>}
                        </span>
                    </button>
                ))}
                {typed && isBridged && (
                    <button
                        className="mx_TelematHome_person"
                        disabled={busy}
                        onClick={() => open({ key: typed, name: typed, open: () => createDm(network.bridge, typed) })}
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
