/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { Button } from "@vector-im/compound-web";

import Modal from "../../../../Modal";
import { useIsPhone } from "../../../../telemat/phone";
import TelematNewChatDialog from "../../dialogs/TelematNewChatDialog";
import { ConnectMessengers } from "../../settings/TelematConnect";

/** In place of the chats for someone who has none yet: how to get them here. On a computer, Telemat's home says it. */
export function FirstChats(): JSX.Element {
    const isPhone = useIsPhone();
    if (!isPhone) {
        return (
            <div className="mx_TelematEmptyList" data-testid="empty-room-list">
                <span>Your chats will be here</span>
            </div>
        );
    }
    return (
        <div className="mx_TelematFirstChats" data-testid="empty-room-list">
            <h2>Bring your chats here</h2>
            <p>Connect the messengers you use, and answer everyone from one app.</p>
            <ConnectMessengers />
            <Button kind="tertiary" size="md" onClick={() => Modal.createDialog(TelematNewChatDialog, {})}>
                Or write to someone on Telemat
            </Button>
        </div>
    );
}
