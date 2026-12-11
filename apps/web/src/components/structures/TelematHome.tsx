/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";
import { ChatSolidIcon, GroupIcon, LinkIcon, ExploreIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { AutoHideScrollbar } from "@element-hq/web-shared-components";

import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { UserTab } from "../views/dialogs/UserTab";
import AccessibleButton from "../views/elements/AccessibleButton";
import { type ViewRoomPayload } from "../../dispatcher/payloads/ViewRoomPayload";
import { createDm, getLogins, NETWORKS } from "../../telemat/bridgeLogin";

/** Which messengers have an account connected, once the bridges answered. */
function useConnectedNetworks(): { bridge: string; name: string }[] | null {
    const [connected, setConnected] = useState<{ bridge: string; name: string }[] | null>(null);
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
            if (!cancelled) setConnected(result.filter((n): n is { bridge: string; name: string } => n !== null));
        });
        return () => {
            cancelled = true;
        };
    }, []);
    return connected;
}

/**
 * Telemat's home, shown when no chat is open: what can be done from here, starting a chat on each connected messenger
 * or on Matrix, and connecting accounts.
 */
export default function TelematHome(): JSX.Element {
    const connected = useConnectedNetworks();
    const [newChatOn, setNewChatOn] = useState<{ bridge: string; name: string } | null>(null);

    return (
        <AutoHideScrollbar className="mx_AutoHideScrollbar mx_HomePage mx_TelematHome" as="main">
            <div className="mx_TelematHome_wrapper">
                <img className="mx_TelematHome_logo" src="/telemat/logo.svg" alt="" />
                <h1>Telemat</h1>
                <p className="mx_TelematHome_tagline">A Matrix client, with your other chats bridged in</p>

                <div className="mx_TelematHome_actions">
                    {connected?.map((network) => (
                        <HomeAction
                            key={network.bridge}
                            icon={<ChatSolidIcon />}
                            title={`New ${network.name} chat`}
                            onClick={() => setNewChatOn(network)}
                        />
                    ))}
                    <HomeAction
                        icon={<ChatSolidIcon />}
                        title="New Matrix chat"
                        onClick={() => dis.dispatch({ action: Action.CreateChat })}
                    />
                    <HomeAction
                        icon={<GroupIcon />}
                        title="New group"
                        onClick={() => dis.dispatch({ action: Action.CreateRoom })}
                    />
                    <HomeAction
                        icon={<LinkIcon />}
                        title={connected?.length ? "Accounts" : "Connect your accounts"}
                        subtitle="Telegram, WhatsApp, Instagram, Messenger, Signal"
                        onClick={() => dis.dispatch({ action: Action.ViewUserSettings, initialTabId: UserTab.Accounts })}
                    />
                    <HomeAction
                        icon={<ExploreIcon />}
                        title="Explore public rooms"
                        onClick={() => dis.fire(Action.ViewRoomDirectory)}
                    />
                </div>

                {newChatOn && <NewChat network={newChatOn} onClose={() => setNewChatOn(null)} />}
            </div>
        </AutoHideScrollbar>
    );
}

function HomeAction({
    icon,
    title,
    subtitle,
    onClick,
}: {
    icon: JSX.Element;
    title: string;
    subtitle?: string;
    onClick: () => void;
}): JSX.Element {
    return (
        <AccessibleButton className="mx_TelematHome_action" onClick={onClick}>
            <span className="mx_TelematHome_actionIcon">{icon}</span>
            <span className="mx_TelematHome_actionText">
                <span className="mx_TelematHome_actionTitle">{title}</span>
                {subtitle && <span className="mx_TelematHome_actionSubtitle">{subtitle}</span>}
            </span>
        </AccessibleButton>
    );
}

/** Starts a chat on a messenger with someone, by phone number or username, and opens it. */
function NewChat({ network, onClose }: { network: { bridge: string; name: string }; onClose: () => void }): JSX.Element {
    const [identifier, setIdentifier] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const hint =
        network.bridge === "telegram"
            ? "Phone number or @username"
            : network.bridge === "whatsapp" || network.bridge === "signal"
              ? "Phone number, with the country code"
              : "Username";

    const start = (): void => {
        setBusy(true);
        setError(null);
        createDm(network.bridge, identifier).then(
            (roomId) => {
                setBusy(false);
                if (!roomId) {
                    setError("The chat couldn't be opened.");
                    return;
                }
                onClose();
                dis.dispatch<ViewRoomPayload>({ action: Action.ViewRoom, room_id: roomId, metricsTrigger: undefined });
            },
            (e) => {
                setBusy(false);
                setError(e.message);
            },
        );
    };

    return (
        <form
            className="mx_TelematHome_newChat"
            onSubmit={(e) => {
                e.preventDefault();
                start();
            }}
        >
            <span className="mx_TelematHome_actionTitle">New {network.name} chat</span>
            <input
                autoFocus
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={hint}
                disabled={busy}
            />
            {error && <span className="mx_TelematHome_error">{error}</span>}
            <div className="mx_TelematHome_newChatButtons">
                <AccessibleButton className="mx_TelematHome_button" onClick={onClose}>
                    Cancel
                </AccessibleButton>
                <AccessibleButton
                    className="mx_TelematHome_button mx_TelematHome_button_primary"
                    onClick={start}
                    disabled={busy || !identifier.trim()}
                >
                    {busy ? "Opening…" : "Open chat"}
                </AccessibleButton>
            </div>
        </form>
    );
}
