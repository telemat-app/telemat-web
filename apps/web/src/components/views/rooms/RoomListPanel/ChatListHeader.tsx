/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext } from "react";
import { IconButton } from "@vector-im/compound-web";
import { SearchIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { RoomListHeaderView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { shouldShowComponent } from "../../../../customisations/helpers/UIComponents";
import { UIComponent } from "../../../../settings/UIFeature";
import { RoomListHeaderViewModel } from "../../../../viewmodels/room-list/RoomListHeaderViewModel";
import { useMatrixClientContext } from "../../../../contexts/MatrixClientContext";
import { SDKContext } from "../../../../contexts/SDKContext.ts";
import defaultDispatcher from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";
import { _t } from "../../../../languageHandler";

/** The name of the picked tab, with the buttons for its chats. */
export function ChatListHeader(): JSX.Element {
    const sdkContext = useContext(SDKContext);
    const matrixClient = useMatrixClientContext();
    const vm = useCreateAutoDisposedViewModel(
        () =>
            new RoomListHeaderViewModel({
                matrixClient,
                spaceStore: sdkContext.spaceStore,
                roomListStore: sdkContext.roomListStore,
            }),
    );
    return <RoomListHeaderView vm={vm} />;
}

/** On a phone the header is above the tabs, with the search as a button, like in Telemat for Android. */
export function PhoneChatListHeader(): JSX.Element {
    return (
        <div className="mx_TelematPhone_header">
            <ChatListHeader />
            {shouldShowComponent(UIComponent.FilterContainer) && (
                <IconButton
                    size="32px"
                    aria-label={_t("action|search")}
                    onClick={() => defaultDispatcher.fire(Action.OpenSpotlight)}
                >
                    <SearchIcon />
                </IconButton>
            )}
        </div>
    );
}
