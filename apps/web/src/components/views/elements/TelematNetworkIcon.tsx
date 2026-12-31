/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import ChatIcon from "@vector-im/compound-design-tokens/assets/web/icons/chat-solid";

import { networkLogo } from "../../../telemat/origin";

/** The logo of a chat's messenger, or a chat bubble for a Matrix chat, which has none. */
export function NetworkIcon({ room }: { room: Room }): JSX.Element {
    const logo = networkLogo(room);
    return logo ? (
        <img className="mx_TelematNetworkIcon" src={logo} alt="" />
    ) : (
        <ChatIcon className="mx_TelematNetworkIcon" aria-hidden />
    );
}
