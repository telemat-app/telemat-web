/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { type Account, accountLabel, accountPhoto } from "../../../telemat/accountProfiles";

/** Which of the user's accounts on a messenger: its photo, or its number without one. */
export function TelematAccountBadge({ account, className }: { account: Account; className?: string }): JSX.Element {
    const photo = accountPhoto(account);
    return (
        <span className={`mx_TelematAccountBadge ${className ?? ""}`} title={`Your account: ${accountLabel(account)}`}>
            {photo ? <img src={photo} alt="" /> : account.number}
        </span>
    );
}
