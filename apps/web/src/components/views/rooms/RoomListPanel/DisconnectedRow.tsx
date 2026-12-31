/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import { ErrorSolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import Modal from "../../../../Modal";
import { connections, CONNECTIONS_UPDATE_EVENT, type Disconnected } from "../../../../telemat/connections";
import { useShowArchived } from "../../../../telemat/offered";
import BaseDialog from "../../dialogs/BaseDialog";
import { LoginFlowView } from "../../settings/tabs/user/AccountsUserSettingsTab";

/** Telemat's word above the chats that a messenger isn't connected, so nothing comes in or goes out, with the way back. */
export function DisconnectedRow(): JSX.Element | null {
    const showArchived = useShowArchived();
    const disconnected = useEventEmitterState(connections, CONNECTIONS_UPDATE_EVENT, () => connections.disconnected);
    useEffect(() => connections.watch(), []);

    if (showArchived) return null;
    return (
        <>
            {disconnected.map((account) => (
                <button
                    key={account.name}
                    type="button"
                    className="mx_TelematArchived mx_TelematDisconnected"
                    onClick={() => {
                        // The bridge gets back by itself what it can't reach: then there's only to look again.
                        if (account.isSignedOut) Modal.createDialog(ReconnectDialog, { account });
                        else void connections.check();
                    }}
                >
                    <span className="mx_TelematArchived_icon" aria-hidden>
                        <ErrorSolidIcon width="22px" height="22px" />
                    </span>
                    <span className="mx_TelematArchived_text">
                        <span className="mx_TelematArchived_title">{account.name} is disconnected</span>
                        <span className="mx_TelematArchived_preview">
                            {account.isSignedOut
                                ? "No messages come or go. Press to reconnect"
                                : "It's trying to reconnect. Press to check again"}
                        </span>
                    </span>
                </button>
            ))}
        </>
    );
}

function ReconnectDialog({ account, onFinished }: { account: Disconnected; onFinished: () => void }): JSX.Element {
    return (
        <BaseDialog title={`Reconnect ${account.name}`} onFinished={onFinished} fixedWidth={false}>
            <div className="mx_Dialog_content mx_TelematAccount">
                <LoginFlowView
                    bridge={account.bridge}
                    name={account.name}
                    onDone={() => {
                        onFinished();
                        void connections.check();
                    }}
                />
            </div>
        </BaseDialog>
    );
}
