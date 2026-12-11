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
import { type Contact, createDm, getContacts, getLogins, NETWORKS, searchUsers } from "../../telemat/bridgeLogin";
import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { mediaFromMxc } from "../../customisations/Media";
import { DirectoryMember, startDmOnFirstMessage } from "../../utils/direct-messages";
import DMRoomMap from "../../utils/DMRoomMap";

type Network = { bridge: string; name: string };
const MATRIX: Network = { bridge: "matrix", name: "Matrix" };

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
    const networks = useMemo(() => [...(connected ?? []), MATRIX], [connected]);
    const [selected, setSelected] = useState<Network>(MATRIX);
    // The first connected messenger is picked once they're known.
    useEffect(() => {
        if (connected?.length) setSelected(connected[0]);
    }, [connected]);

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
                                {logos[PROTOCOL_BY_BRIDGE[network.bridge]] ? (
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
                        title={connected?.length ? "Accounts" : "Connect your accounts"}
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
    const isMatrix = network.bridge === MATRIX.bridge;

    useEffect(() => {
        if (!isMatrix) getContacts(network.bridge).then(setContacts, () => setContacts([]));
    }, [network.bridge, isMatrix]);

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
            const search = isMatrix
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
        const term = query.trim().toLowerCase();
        const matching = contacts
            .filter(
                (c) =>
                    !term ||
                    (c.name ?? "").toLowerCase().includes(term) ||
                    (c.identifiers ?? []).some((i) => i.toLowerCase().includes(term)),
            )
            .slice(0, term ? 20 : 8)
            .map(fromContact);
        const seen = new Set(matching.map((p) => p.key));
        return [...matching, ...found.filter((p) => !seen.has(p.key))];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contacts, found, query]);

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
    const placeholder = isMatrix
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
                {typed && !isMatrix && (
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
