/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useState } from "react";
import { EventType, type Room } from "matrix-js-sdk/src/matrix";

import dis from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { loadOlderHistory, roomBridge } from "../../../telemat/bridgeLogin";
import AccessibleButton from "../elements/AccessibleButton";
import Spinner from "../elements/Spinner";

type State = "loading" | "more" | "done" | "unsupported" | "error";

/**
 * At the start of a bridged chat: its older history, which the bridge brings from the messenger (from the phone for
 * WhatsApp) once the user has scrolled up to here, part by part, and when there's none left, that the chat is whole.
 */
export default function TelematOlderHistory({ room }: { room: Room }): JSX.Element | null {
    const bridge = room.currentState.getStateEvents("m.bridge")[0]?.getContent();
    const network = roomBridge(bridge?.protocol, bridge?.bridgebot);
    const [state, setState] = useState<State>("loading");
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(() => {
        if (!network) return;
        setState("loading");
        loadOlderHistory(network.bridge, room.roomId).then(
            (result) => {
                setState(result);
                if (result !== "more") return;
                // The older messages go before what the timeline has already loaded: it starts again from the top of the
                // chat to show them, which brings this back for the next part.
                const create = room.currentState.getStateEvents(EventType.RoomCreate, "");
                room.refreshLiveTimeline().then(() => {
                    dis.dispatch<ViewRoomPayload>({
                        action: Action.ViewRoom,
                        room_id: room.roomId,
                        event_id: create?.getId(),
                        highlighted: false,
                        metricsTrigger: undefined,
                    });
                });
            },
            (e) => {
                setError(e.message);
                setState("error");
            },
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [room, network?.bridge]);

    useEffect(load, [load]);

    if (!network) return null;
    let content: JSX.Element;
    switch (state) {
        case "loading":
        case "more":
            content = (
                <>
                    <Spinner size={16} />
                    <span>Loading older messages from {network.name}…</span>
                </>
            );
            break;
        case "done":
            content = <span>This is the whole chat: there's nothing older on {network.name}.</span>;
            break;
        case "unsupported":
            content = <span>Older messages from {network.name} can't be loaded here.</span>;
            break;
        case "error":
            content = (
                <>
                    <span>
                        Older messages from {network.name} couldn't be loaded{error ? `: ${error}` : ""}.
                    </span>
                    <AccessibleButton kind="link_inline" onClick={load}>
                        Try again
                    </AccessibleButton>
                </>
            );
            break;
    }
    return <div className="mx_TelematOlderHistory">{content}</div>;
}
