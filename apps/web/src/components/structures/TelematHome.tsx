/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { TelematOptional } from "../views/elements/TelematOptional";
import React, { type JSX, useState } from "react";
import { ChatProblemIcon, GroupIcon, LinkIcon, ExploreIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { AutoHideScrollbar } from "@element-hq/web-shared-components";

import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { UserTab } from "../views/dialogs/UserTab";
import AccessibleButton from "../views/elements/AccessibleButton";
import { NewChat, useConnectedNetworks } from "./TelematNewChat";
import { ConnectMessengers } from "../views/settings/TelematConnect";
import { TelematWallpaperPatch } from "../views/elements/TelematWallpaper";
import Modal from "../../Modal";
import TelematFeedbackDialog from "../views/dialogs/TelematFeedbackDialog";

/**
 * Telemat's home, shown when no chat is open: a new chat on any of the connected messengers or on Matrix, found by
 * name like in search, and the rest of what can be done from here.
 */
export default function TelematHome(): JSX.Element {
    const connected = useConnectedNetworks();
    const [group, setGroup] = useState(false);

    return (
        <AutoHideScrollbar className="mx_AutoHideScrollbar mx_HomePage mx_TelematHome" as="main">
            <TelematOptional>
                <TelematWallpaperPatch className="mx_TelematWallpaper_home" />
            </TelematOptional>
            <div className="mx_TelematHome_wrapper">
                <img className="mx_TelematHome_logo" src="/telemat/logo.svg" alt="" />
                <h1>Telemat</h1>
                <p className="mx_TelematHome_tagline">All your chats in one place</p>

                {connected?.length === 0 && (
                    <section className="mx_TelematHome_connect">
                        <h2>Bring your chats here</h2>
                        <p>Connect the messengers you use, and answer everyone from one app.</p>
                        <ConnectMessengers />
                    </section>
                )}
                <NewChat group={group} onGroupChange={setGroup} />

                <div className="mx_TelematHome_actions">
                    <HomeAction icon={<GroupIcon />} title="New group" onClick={() => setGroup(true)} />
                    <HomeAction
                        icon={<LinkIcon />}
                        title="Messengers"
                        onClick={() =>
                            dis.dispatch({
                                action: Action.ViewUserSettings,
                                initialTabId: UserTab.Accounts,
                            })
                        }
                    />
                    <HomeAction
                        icon={<ExploreIcon />}
                        title="Public chats"
                        onClick={() => dis.fire(Action.ViewRoomDirectory)}
                    />
                    <HomeAction
                        icon={<ChatProblemIcon />}
                        title="Feedback"
                        onClick={() => Modal.createDialog(TelematFeedbackDialog)}
                    />
                </div>
            </div>
        </AutoHideScrollbar>
    );
}

function HomeAction({ icon, title, onClick }: { icon: JSX.Element; title: string; onClick: () => void }): JSX.Element {
    return (
        <AccessibleButton className="mx_TelematHome_action" onClick={onClick}>
            <span className="mx_TelematHome_actionIcon">{icon}</span>
            <span className="mx_TelematHome_actionTitle">{title}</span>
        </AccessibleButton>
    );
}
