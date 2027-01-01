/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { useCallback, type JSX, type ReactNode, useContext } from "react";
import {
    RoomListView as SharedRoomListView,
    useCreateAutoDisposedViewModel,
    type Room as SharedRoom,
} from "@element-hq/web-shared-components";
import { Room } from "matrix-js-sdk/src/matrix";

import RoomAvatar from "../../avatars/RoomAvatar";
import { PreviewRoomAvatarData } from "../../../../viewmodels/room-list/PreviewRoomAvatarData";
import { getKeyBindingsManager } from "../../../../KeyBindingsManager";
import { KeyBindingAction } from "../../../../accessibility/KeyboardShortcuts";
import { Landmark, LandmarkNavigation } from "../../../../accessibility/LandmarkNavigation";
import { RoomListViewModel } from "../../../../viewmodels/room-list/RoomListViewModel";
import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { ArchivedChats, ArchiveHeader } from "./ArchivedChats";
import { FocusBar } from "./FocusBar";
import { DisconnectedRow } from "./DisconnectedRow";
import { LaterRow } from "./LaterRow";
import { useEmptyList } from "./EmptyList";
import { AccountChips } from "./AccountChips";
import { ChatFilters } from "./ChatFilters";
import { useEventEmitterState } from "../../../../hooks/useEventEmitter";
import { MetaSpace, UPDATE_SELECTED_SPACE } from "../../../../stores/spaces";
import { networkLogo } from "../../../../telemat/origin";

/**
 * RoomListView component using shared components with proper MVVM pattern.
 */
export function RoomListView(): JSX.Element {
    const sdkContext = useContext(SDKContext);

    // Create and auto-dispose ViewModel instance
    const vm = useCreateAutoDisposedViewModel(
        () =>
            new RoomListViewModel({
                client: sdkContext.client!,
                roomViewStore: sdkContext.roomViewStore,
                spaceStore: sdkContext.spaceStore,
                roomListStore: sdkContext.roomListStore,
            }),
    );

    // Telemat: under Home, every chat, each bridged chat's avatar has its messenger's logo, like in Telemat for Android.
    // and in a messenger with several accounts, the badge has the account's number, as the same person can be there twice.
    const showNetworkBadges = useEventEmitterState(
        sdkContext.spaceStore,
        UPDATE_SELECTED_SPACE,
        () =>
            sdkContext.spaceStore.activeSpace === MetaSpace.Home ||
            !!sdkContext.spaceStore.telematGroupOf(sdkContext.spaceStore.activeSpace),
    );

    // Render avatar for each room - memoized to prevent re-renders
    const renderAvatar = useCallback(
        (room: SharedRoom): ReactNode => {
            // Telemat: a larger avatar without the presence ring, like Telemat for Android.
            if (room instanceof Room) {
                // The messengers of a person with several, each once.
                const chats = vm.personChatsOf(room.roomId);
                const logos = [...new Set(chats?.map(networkLogo))].filter((logo) => logo !== null).slice(0, 3);
                if (logos.length > 0) {
                    return (
                        <span className="mx_TelematAvatar">
                            <RoomAvatar size="44px" room={room} />
                            <span className="mx_TelematAvatar_networks">
                                {logos.map((logo) => (
                                    <img key={logo} className="mx_TelematAvatar_network" src={logo} alt="" />
                                ))}
                            </span>
                        </span>
                    );
                }
                const logo = showNetworkBadges ? networkLogo(room) : null;
                const account = logo ? sdkContext.spaceStore.telematAccountNumber(room.roomId) : undefined;
                return (
                    <span className="mx_TelematAvatar">
                        <RoomAvatar size="44px" room={room} />
                        {logo && <img className="mx_TelematAvatar_network" src={logo} alt="" />}
                        {account && <span className="mx_TelematAvatar_account">{account}</span>}
                    </span>
                );
            }
            // A preview item has no `Room`, only the data needed for its avatar
            if (room instanceof PreviewRoomAvatarData) return <RoomAvatar size="44px" oobData={room} />;
            return null;
        },
        [showNetworkBadges, sdkContext.spaceStore, vm],
    );

    // Handle keyboard navigation for landmarks
    const onKeyDown = useCallback((ev: React.KeyboardEvent) => {
        const navAction = getKeyBindingsManager().getNavigationAction(ev);
        if (navAction === KeyBindingAction.NextLandmark || navAction === KeyBindingAction.PreviousLandmark) {
            LandmarkNavigation.findAndFocusNextLandmark(
                Landmark.ROOM_LIST,
                navAction === KeyBindingAction.PreviousLandmark,
            );
            ev.stopPropagation();
            ev.preventDefault();
        }
    }, []);

    const emptyList = useEmptyList();

    return (
        <>
            <FocusBar />
            <ArchiveHeader />
            <ChatFilters />
            <AccountChips />
            <SharedRoomListView
                vm={vm}
                renderAvatar={renderAvatar}
                onKeyDown={onKeyDown}
                listHeader={
                    <>
                        <DisconnectedRow />
                        <LaterRow />
                        <ArchivedChats />
                    </>
                }
                emptyList={emptyList}
            />
        </>
    );
}
