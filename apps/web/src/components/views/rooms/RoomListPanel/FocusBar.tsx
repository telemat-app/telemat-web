/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { Button } from "@vector-im/compound-web";

import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { calm, CALM_UPDATE_EVENT, describeUntil, setCalm } from "../../../../telemat/calm";
import { snackbar } from "../../../../telemat/snackbar";

export const endFocus = (): void =>
    void setCalm({ focus: { on: false } }).catch(() =>
        snackbar.show({ text: "Couldn't end it. Check your connection and try again." }),
    );

/** Above the chats while the user focuses: why there are only some, and the way back to the others. */
export function FocusBar(): JSX.Element | null {
    const { isFocused, focusUntil } = useEventEmitterState(calm, CALM_UPDATE_EVENT, () => calm.state);
    if (!isFocused) return null;
    return (
        <div className="mx_TelematFocusBar" role="status">
            <span className="mx_TelematFocusBar_text">
                <strong>Focus</strong>
                <span>Favourites only, {describeUntil(focusUntil)}</span>
            </span>
            <Button kind="tertiary" size="md" onClick={endFocus}>
                End
            </Button>
        </div>
    );
}
