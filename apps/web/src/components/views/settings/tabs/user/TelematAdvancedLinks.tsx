/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { Action } from "../../../../../dispatcher/actions";
import dis from "../../../../../dispatcher/dispatcher";
import { type OpenToTabPayload } from "../../../../../dispatcher/payloads/OpenToTabPayload";
import { showLabsFlags } from "./LabsUserSettingsTab";
import { useIsPhone } from "../../../../../telemat/phone";
import AccessibleButton from "../../../elements/AccessibleButton";
import { UserTab } from "../../../dialogs/UserTab";
import { SettingsSubsection } from "../../shared/SettingsSubsection";

/** Settings → Advanced: the ways to the pages only a few need, which aren't in the list. */
export function TelematAdvancedLinks(): JSX.Element {
    const isPhone = useIsPhone();
    const links: [UserTab, string][] = [[UserTab.Sidebar, "Tabs beside the chats"]];
    // No keyboard to press them on.
    if (!isPhone) links.unshift([UserTab.Keyboard, "Keyboard shortcuts"]);
    if (showLabsFlags()) links.push([UserTab.Labs, "Labs"]);
    return (
        <SettingsSubsection>
            {links.map(([tab, label]) => (
                <AccessibleButton
                    key={tab}
                    kind="link"
                    onClick={() =>
                        dis.dispatch<OpenToTabPayload>({ action: Action.ViewUserSettings, initialTabId: tab })
                    }
                >
                    {label}
                </AccessibleButton>
            ))}
        </SettingsSubsection>
    );
}
