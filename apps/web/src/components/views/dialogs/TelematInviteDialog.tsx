/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";
import CopyableText from "../elements/CopyableText";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { createServerInvite, type ServerInvite } from "../../../telemat/serverInvites";

interface Props {
    onFinished: () => void;
}

const USES = [
    { uses: 1, label: "One person" },
    { uses: 5, label: "Up to 5" },
    { uses: 20, label: "Up to 20" },
];

/** For the server's admins: a link with which someone can make an account on it. */
export default function TelematInviteDialog({ onFinished }: Props): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const [uses, setUses] = useState(1);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [invite, setInvite] = useState<ServerInvite | null>(null);

    const create = (): void => {
        setBusy(true);
        setError(null);
        createServerInvite(client, uses)
            .then(setInvite, (e) => setError(e.message))
            .finally(() => setBusy(false));
    };

    if (invite) {
        const share = { text: "Join me on Telemat", url: invite.link };
        const canShare = !!navigator.share && (navigator.canShare?.(share) ?? true);
        const until = new Date(invite.expires_at).toLocaleDateString(undefined, { day: "numeric", month: "long" });
        return (
            <BaseDialog className="mx_TelematInviteDialog" onFinished={onFinished} title="Invite link">
                <div className="mx_Dialog_content">
                    <p>
                        {invite.uses === 1 ? "One person" : `Up to ${invite.uses} people`} can make an account with it,
                        until {until}. Send it only to {invite.uses === 1 ? "them" : "those you invite"}.
                    </p>
                    <CopyableText getTextToCopy={() => invite.link}>{invite.link}</CopyableText>
                    <p>Or just the code:</p>
                    <CopyableText getTextToCopy={() => invite.code}>{invite.code}</CopyableText>
                </div>
                <DialogButtons
                    primaryButton={canShare ? "Share link" : "Done"}
                    onPrimaryButtonClick={canShare ? () => void navigator.share(share).catch(() => {}) : onFinished}
                    cancelButton="Done"
                    hasCancel={canShare}
                    onCancel={onFinished}
                />
            </BaseDialog>
        );
    }

    return (
        <BaseDialog className="mx_TelematInviteDialog" onFinished={onFinished} title="Invite to Telemat">
            <div className="mx_Dialog_content">
                <p>
                    Makes a link for signing up on {client.getDomain()}, valid for 14 days. How many people is it for?
                </p>
                <div className="mx_TelematHome_networks" role="radiogroup" aria-label="How many people it's for">
                    {USES.map(({ uses: n, label }) => (
                        <button
                            type="button"
                            key={n}
                            role="radio"
                            aria-checked={n === uses}
                            className={
                                "mx_TelematHome_network" + (n === uses ? " mx_TelematHome_network_selected" : "")
                            }
                            onClick={() => setUses(n)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                {error && <p className="mx_TelematHome_error">{error}</p>}
            </div>
            <DialogButtons
                primaryButton={busy ? "Creating…" : "Create link"}
                primaryDisabled={busy}
                onPrimaryButtonClick={create}
                onCancel={onFinished}
            />
        </BaseDialog>
    );
}
