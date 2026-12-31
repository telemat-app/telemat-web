/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import React, { type JSX } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { ErrorSolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { useEventEmitterState } from "../../../hooks/useEventEmitter";
import { delivery, DELIVERY_UPDATE_EVENT } from "../../../telemat/delivery";

/** Under a message of the user's that didn't reach the messenger: that it didn't, and a way to send it again. */
export function TelematNotDelivered({ mxEvent }: { mxEvent: MatrixEvent }): JSX.Element | null {
    const failure = useEventEmitterState(delivery, DELIVERY_UPDATE_EVENT, () => delivery.failureOf(mxEvent));
    const isRetrying = useEventEmitterState(delivery, DELIVERY_UPDATE_EVENT, () => delivery.isRetrying(mxEvent));
    if (!failure || mxEvent.isRedacted()) return null;
    const { network, isCertain, reason, canRetry } = failure;
    return (
        <div className="mx_TelematNotDelivered" title={reason}>
            <ErrorSolidIcon width="16px" height="16px" />
            <span>
                {isCertain ? `Not sent to ${network}` : `May not have reached ${network}`}
                {!canRetry && `: ${reason}`}
            </span>
            {canRetry && (
                <button type="button" disabled={isRetrying} onClick={() => void delivery.retry(mxEvent)}>
                    {isRetrying ? "Sending…" : isCertain ? "Try again" : "Send again"}
                </button>
            )}
        </div>
    );
}
