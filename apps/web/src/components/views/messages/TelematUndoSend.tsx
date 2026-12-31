/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { undoSend, UNDO_SEND_UPDATE_EVENT } from "../../../telemat/undoSend";

/** Beside a message that hasn't left yet: takes it back. It takes no room, so nothing moves when it's gone. */
export function TelematUndoSend({ mxEvent }: { mxEvent: MatrixEvent }): JSX.Element | null {
    const isHeld = useEventEmitterState(undoSend, UNDO_SEND_UPDATE_EVENT, () => undoSend.isHeld(mxEvent));
    if (!isHeld) return null;
    return (
        <button type="button" className="mx_TelematUndoSend" onClick={() => undoSend.undo(mxEvent)}>
            Undo
        </button>
    );
}
