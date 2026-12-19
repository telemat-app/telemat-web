/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { useContext, useMemo } from "react";
import classNames from "classnames";
import { type MatrixEvent, ClientEvent, type ClientEventHandlerMap } from "matrix-js-sdk/src/matrix";
import { secureRandomString } from "matrix-js-sdk/src/randomstring";
import { Tooltip } from "@vector-im/compound-web";
import { useEventPresentation } from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import Modal from "../../../Modal";
import {
    locationEventGeoUri,
    getLocationShareErrorMessage,
    LocationShareError,
    isSelfLocation,
} from "../../../utils/location";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { SmartMarker, Map, LocationViewDialog } from "../location";
import { type IBodyProps } from "./IBodyProps";
import { createReconnectedListener } from "../../../utils/connection";
import { SDKContextClass } from "../../../contexts/SDKContextClass";
import { nativeChatLink } from "../../../telemat/nativeChats";

interface IState {
    error?: Error;
}

export default class MLocationBody extends React.Component<IBodyProps, IState> {
    public static contextType = MatrixClientContext;
    declare public context: React.ContextType<typeof MatrixClientContext>;

    private unmounted = false;
    private mapId: string;
    private reconnectedListener: ClientEventHandlerMap[ClientEvent.Sync];

    public constructor(props: IBodyProps) {
        super(props);

        // multiple instances of same map might be in document
        // eg thread and main timeline, reply
        const idSuffix = `${props.mxEvent.getId()}_${secureRandomString(8)}`;
        this.mapId = `mx_MLocationBody_${idSuffix}`;

        this.reconnectedListener = createReconnectedListener(this.clearError);

        this.state = {};
    }

    private onClick = (): void => {
        Modal.createDialog(
            LocationViewDialog,
            {
                mxEvent: this.props.mxEvent,
            },
            "mx_LocationViewDialog_wrapper",
            false, // isPriority
            true, // isStatic
        );
    };

    private clearError = (): void => {
        this.context.off(ClientEvent.Sync, this.reconnectedListener);
        this.setState({ error: undefined });
    };

    private onError = (error: Error): void => {
        if (this.unmounted) return;
        this.setState({ error });
        // Unregister first in case we already had it registered
        this.context.off(ClientEvent.Sync, this.reconnectedListener);
        this.context.on(ClientEvent.Sync, this.reconnectedListener);
    };

    public componentDidMount(): void {
        this.unmounted = false;
    }

    public componentWillUnmount(): void {
        this.unmounted = true;
        this.context.off(ClientEvent.Sync, this.reconnectedListener);
    }

    public render(): React.ReactElement<HTMLDivElement> {
        const body = this.state.error ? (
            <LocationBodyFallbackContent error={this.state.error} event={this.props.mxEvent} />
        ) : (
            <LocationBodyContent
                mxEvent={this.props.mxEvent}
                mapId={this.mapId}
                onError={this.onError}
                tooltip={_t("location_sharing|expand_map")}
                onClick={this.onClick}
            />
        );
        return (
            <>
                {body}
                <BridgedLiveLocationNote event={this.props.mxEvent} />
            </>
        );
    }
}

/**
 * Telemat: the app a live location bridged from a messenger can only be followed in, e.g. "WhatsApp", or undefined for
 * any other location. The bridges send only where it started, as "Live location: …" (WhatsApp) or "Live Location (see
 * your Telegram client for live updates): …" (Telegram).
 */
function bridgedLiveLocationApp(event: MatrixEvent): string | undefined {
    const content = event.getContent();
    const text = [content["org.matrix.msc3488.location"]?.description, content.body].filter(
        (t): t is string => typeof t === "string",
    );
    if (!text.some((t) => t.toLowerCase().startsWith("live location"))) return undefined;
    if (text.some((t) => t.includes("Telegram"))) return "Telegram";
    if (text.some((t) => t.includes("WhatsApp"))) return "WhatsApp";
    return "the messenger's app";
}

/** Telemat: under a bridged live location, that only its messenger follows it, with a link to the chat there. */
const BridgedLiveLocationNote: React.FC<{ event: MatrixEvent }> = ({ event }) => {
    const client = useContext(MatrixClientContext);
    const app = bridgedLiveLocationApp(event);
    if (!app) return null;
    const roomId = event.getRoomId();
    const network = roomId ? SDKContextClass.instance.roomListStore.inboxes.inboxOf(roomId) : undefined;
    const room = roomId ? client.getRoom(roomId) : undefined;
    const topic = room?.currentState.getStateEvents("m.room.topic", "")?.getContent().topic;
    const link = nativeChatLink(network, typeof topic === "string" ? topic : undefined);
    return (
        <div className="mx_MLocationBody_liveNote">
            Live location: the map shows where it started. It can only be followed in{" "}
            {link ? (
                <a href={link} target="_blank" rel="noreferrer noopener">
                    {app}
                </a>
            ) : (
                app
            )}
            .
        </div>
    );
};

export const LocationBodyFallbackContent: React.FC<{ event: MatrixEvent; error: Error }> = ({ error, event }) => {
    const errorType = error?.message as LocationShareError;
    const message = `${_t("location_sharing|failed_load_map")}: ${getLocationShareErrorMessage(errorType)}`;

    const locationFallback = isSelfLocation(event.getContent())
        ? _t("timeline|m.location|self_location") + event.getContent()?.body
        : _t("timeline|m.location|location") + event.getContent()?.body;

    return (
        <div className="mx_EventTile_body mx_MLocationBody">
            <span className={errorType !== LocationShareError.MapStyleUrlNotConfigured ? "mx_EventTile_tileError" : ""}>
                {message}
            </span>
            <br />
            {locationFallback}
        </div>
    );
};

interface LocationBodyContentProps {
    mxEvent: MatrixEvent;
    mapId: string;
    tooltip: string;
    onError: (error: Error) => void;
    onClick?: () => void;
}
export const LocationBodyContent: React.FC<LocationBodyContentProps> = ({
    mxEvent,
    mapId,
    tooltip,
    onError,
    onClick,
}) => {
    const { layout } = useEventPresentation();

    // Find the message panel boundary so the tooltip hides when it would overlap the composer
    const boundaryEl = useMemo(() => document.querySelector<HTMLElement>(".mx_RoomView_messagePanel") ?? undefined, []);

    // only pass member to marker when should render avatar marker
    const markerRoomMember = isSelfLocation(mxEvent.getContent()) ? mxEvent.sender : undefined;
    const geoUri = locationEventGeoUri(mxEvent);

    const mapElement = (
        <Map id={mapId} centerGeoUri={geoUri} onClick={onClick} onError={onError} className="mx_MLocationBody_map">
            {({ map }) => (
                <SmartMarker
                    map={map}
                    id={`${mapId}-marker`}
                    geoUri={geoUri}
                    roomMember={markerRoomMember ?? undefined}
                />
            )}
        </Map>
    );

    return (
        <div className={classNames("mx_MLocationBody", { mx_MLocationBody_bubble: layout === "bubble" })}>
            <Tooltip label={tooltip} boundary={boundaryEl}>
                <div className="mx_MLocationBody_map">{mapElement}</div>
            </Tooltip>
        </div>
    );
};
