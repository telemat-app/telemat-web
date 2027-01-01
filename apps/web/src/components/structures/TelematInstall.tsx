/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { Button, IconButton } from "@vector-im/compound-web";
import { CloseIcon, DownloadIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { alreadyInstalled, hideInstallBar, useInstallBarHidden, useInstallWay } from "../../telemat/install";
import { install } from "../../telemat/showInstall";
import { useIsPhone } from "../../telemat/phone";
import { useAppUpdate } from "../../telemat/appUpdate";

/** Above the chat list on phones, until it's installed or closed: adds Telemat to the home screen. */
export function TelematInstallBar(): JSX.Element | null {
    const way = useInstallWay();
    const isHidden = useInstallBarHidden();
    const isPhone = useIsPhone();
    // One bar at a time.
    const isUpdateAvailable = useAppUpdate();
    if (!way || isHidden || !isPhone || isUpdateAvailable) return null;
    return (
        <div className="mx_TelematUpdateBar" role="status">
            <span>Add Telemat to the home screen</span>
            <Button size="md" onClick={install}>
                Install
            </Button>
            <Button size="md" kind="tertiary" onClick={alreadyInstalled}>
                I have it
            </Button>
            <IconButton size="28px" aria-label="Don't show again" onClick={hideInstallBar}>
                <CloseIcon />
            </IconButton>
        </div>
    );
}

/** On the welcome page, before signing in. */
export function TelematInstallButton(): JSX.Element | null {
    if (!useInstallWay()) return null;
    return (
        <Button className="mx_TelematInstallButton" kind="secondary" size="md" Icon={DownloadIcon} onClick={install}>
            Add to home screen
        </Button>
    );
}
