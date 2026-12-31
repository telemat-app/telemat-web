/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { snackbar, SNACKBAR_UPDATE_EVENT } from "../../../telemat/snackbar";

/** What was just done, at the bottom of the screen, with its undo. */
export function TelematSnackbar(): JSX.Element {
    const snack = useEventEmitterState(snackbar, SNACKBAR_UPDATE_EVENT, () => snackbar.current);
    return (
        // There all the time, for screen readers to say what appears in it.
        <div className="mx_TelematSnackbar" role="status">
            {snack && (
                <div className="mx_TelematSnackbar_snack" key={snack.text}>
                    <span>{snack.text}</span>
                    {snack.action && (
                        <button
                            type="button"
                            onClick={() => {
                                const { onClick } = snack.action!;
                                snackbar.dismiss(snack);
                                onClick();
                            }}
                        >
                            {snack.action.label}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
