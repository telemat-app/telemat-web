/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useState } from "react";
import { Button } from "@vector-im/compound-web";

import SettingsTab from "../SettingsTab";
import { SettingsSubsectionText } from "../../shared/SettingsSubsection";
import { SettingsSection } from "../../shared/SettingsSection";
import Spinner from "../../../elements/Spinner";
import { LoginFlowView } from "../../TelematConnect";
import { type BridgeLogin, getLogins, logout, NETWORKS } from "../../../../../telemat/bridgeLogin";
import { MessengerIcon } from "../../../../../telemat/MessengerIcon";

/**
 * Telemat's Messengers: the messengers connected to the user's Matrix account through the bridges, connected and
 * disconnected here instead of in a chat with each bridge's bot.
 */
export default function AccountsUserSettingsTab(): JSX.Element {
    return (
        <SettingsTab>
            <SettingsSection>
                <SettingsSubsectionText>
                    Your chats on other messengers, here with the others. Each messenger&apos;s own app keeps working.
                </SettingsSubsectionText>
                {NETWORKS.map((network) => (
                    <NetworkRow key={network.bridge} bridge={network.bridge} name={network.name} />
                ))}
            </SettingsSection>
        </SettingsTab>
    );
}

function NetworkRow({ bridge, name }: { bridge: string; name: string }): JSX.Element {
    const [logins, setLogins] = useState<BridgeLogin[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [connecting, setConnecting] = useState(false);

    const refresh = useCallback(() => {
        getLogins(bridge)
            .then((l) => {
                setLogins(l);
                setError(null);
            })
            .catch((e) => setError(e.message));
    }, [bridge]);
    useEffect(refresh, [refresh]);

    return (
        <div className="mx_TelematAccount">
            <div className="mx_TelematAccount_header">
                <MessengerIcon network={name} />
                <span className="mx_TelematAccount_name">{name}</span>
                {!connecting && (
                    <Button kind="secondary" size="md" onClick={() => setConnecting(true)}>
                        {logins?.length ? "Connect another" : "Connect"}
                    </Button>
                )}
            </div>
            {error && <div className="mx_TelematAccount_error">{error}</div>}
            {logins === null && !error && <Spinner size={16} />}
            {logins?.map((login) => (
                <div key={login.id} className="mx_TelematAccount_login">
                    <span>
                        {login.name || login.id}
                        <span className="mx_TelematAccount_state"> · {stateText(login)}</span>
                    </span>
                    <Button
                        kind="tertiary"
                        size="md"
                        destructive
                        onClick={() => {
                            if (!confirm(`Disconnect ${login.name || login.id} from Telemat? Its chats stay.`)) return;
                            logout(bridge, login.id).then(refresh, (e) => setError(e.message));
                        }}
                    >
                        Disconnect
                    </Button>
                </div>
            ))}
            {connecting && (
                <LoginFlowView
                    bridge={bridge}
                    name={name}
                    onDone={() => {
                        setConnecting(false);
                        refresh();
                    }}
                />
            )}
        </div>
    );
}

function stateText(login: BridgeLogin): string {
    switch (login.state?.state_event) {
        case "CONNECTED":
            return "connected";
        case "CONNECTING":
        case "BACKFILLING":
            return "connecting";
        case "BAD_CREDENTIALS":
            return "signed out, connect again";
        case "TRANSIENT_DISCONNECT":
        case "UNKNOWN_ERROR":
            return "having trouble";
        case undefined:
            return "connected";
        default:
            return (login.state?.state_event ?? "").toLowerCase().replace(/_/g, " ");
    }
}
