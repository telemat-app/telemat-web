/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useSyncExternalStore } from "react";
import { type MatrixEvent, type Room, RoomEvent } from "matrix-js-sdk/src/matrix";
import { Button } from "@vector-im/compound-web";
import { VisibilityOffIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { logger } from "matrix-js-sdk/src/logger";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { endAnonymousViewing, isViewingAnonymously, subscribeAnonymousViewing } from "../../../telemat/anonymousViewing";
import { clearRoomNotification } from "../../../utils/notifications";

/** Stays above the messages for as long as the chat is viewed anonymously. Sending something there ends that. */
export function TelematAnonymousBanner({ room }: { room: Room }): JSX.Element | null {
    const client = useMatrixClientContext();
    const active = useSyncExternalStore(subscribeAnonymousViewing, () => isViewingAnonymously(room.roomId));

    const markAsRead = useCallback((): void => {
        endAnonymousViewing();
        clearRoomNotification(room, client).catch((e) => logger.warn("Failed to mark the chat as read", e));
    }, [room, client]);

    useEffect(() => {
        if (!active) return;
        const onLocalEcho = (event: MatrixEvent): void => {
            if (event.getSender() === client.getUserId()) markAsRead();
        };
        room.on(RoomEvent.LocalEchoUpdated, onLocalEcho);
        return () => {
            room.off(RoomEvent.LocalEchoUpdated, onLocalEcho);
        };
    }, [active, room, client, markAsRead]);

    if (!active) return null;
    return (
        <div className="mx_TelematAnonymousBanner" role="status">
            <VisibilityOffIcon width="20px" height="20px" aria-hidden />
            <div className="mx_TelematAnonymousBanner_text">
                <strong>Viewing anonymously</strong>
                <span>They won&apos;t see that you read this. Replying marks it as read.</span>
            </div>
            <Button size="md" kind="tertiary" onClick={markAsRead}>
                Mark as read
            </Button>
        </div>
    );
}
