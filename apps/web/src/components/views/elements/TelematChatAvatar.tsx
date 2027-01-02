/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { ACCOUNT_PROFILES_UPDATE_EVENT, accountProfiles } from "../../../telemat/accountProfiles";
import { networkLogo } from "../../../telemat/origin";
import { TelematAccountBadge } from "./TelematAccountBadge";

/** A chat's avatar with its messenger's logo, and with which of the user's accounts on it, when there are several. */
export function TelematChatAvatar({ room, children }: { room: Room; children: ReactNode }): JSX.Element {
    useEventEmitterState(accountProfiles, ACCOUNT_PROFILES_UPDATE_EVENT, () => accountProfiles.version);
    const logo = networkLogo(room);
    const account = logo ? accountProfiles.ofChat(room.roomId) : undefined;
    return (
        <span className="mx_TelematAvatar">
            {children}
            {logo && <img className="mx_TelematAvatar_network" src={logo} alt="" />}
            {account && <TelematAccountBadge account={account} className="mx_TelematAvatar_account" />}
        </span>
    );
}
