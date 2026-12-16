/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { IconButton, Text, Tooltip } from "@vector-im/compound-web";

import ContextMenu, { alwaysAboveRightOf, ChevronFace, useContextMenu } from "../../structures/ContextMenu";
import SdkConfig from "../../../SdkConfig";

// A 3x3 grid of dots, like other apps' launchers.
const GRID =
    "M5 5h2v2H5zM11 5h2v2h-2zM17 5h2v2h-2zM5 11h2v2H5zM11 11h2v2h-2zM17 11h2v2h-2zM5 17h2v2H5zM11 17h2v2h-2zM17 17h2v2h-2z";

function Icon({ path, size }: { path: string; size: number }): JSX.Element {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            <path d={path} />
        </svg>
    );
}

/**
 * The organisation's other apps (wiki, mail, tasks...), from the "telemat_apps" config of the address Telemat is
 * served at, e.g. config.chat.lilinav.com.json; nothing where there are none.
 */
export default function TelematAppsButton({ isPanelCollapsed }: { isPanelCollapsed: boolean }): JSX.Element | null {
    const [menuDisplayed, handle, openMenu, closeMenu] = useContextMenu<HTMLButtonElement>();
    const apps = SdkConfig.get("telemat_apps");
    if (!apps?.length) return null;

    let button = (
        <IconButton
            aria-label="Apps"
            className={classNames("mx_QuickSettingsButton", "mx_TelematAppsButton", { expanded: !isPanelCollapsed })}
            onClick={openMenu}
            ref={handle}
        >
            <>
                <Icon path={GRID} size={20} />
                {!isPanelCollapsed && (
                    <Text className="mx_QuickSettingsButton_label" as="span" size="md">
                        Apps
                    </Text>
                )}
            </>
        </IconButton>
    );
    if (isPanelCollapsed) {
        button = (
            <Tooltip label="Apps" placement="right">
                {button}
            </Tooltip>
        );
    }

    return (
        <>
            {button}
            {menuDisplayed && handle.current && (
                <ContextMenu
                    {...alwaysAboveRightOf(handle.current.getBoundingClientRect(), ChevronFace.None, 16)}
                    wrapperClassName="mx_TelematApps_wrapper"
                    onFinished={closeMenu}
                    managed={false}
                    focusLock={true}
                    role="navigation"
                    aria-label="Apps"
                >
                    <div className="mx_TelematApps">
                        {apps.map((app) => {
                            const here = new URL(app.url).hostname === window.location.hostname;
                            return (
                                <a
                                    key={app.url}
                                    href={app.url}
                                    className={classNames("mx_TelematApps_app", { mx_TelematApps_here: here })}
                                    aria-current={here ? "page" : undefined}
                                    target={here ? undefined : "_blank"}
                                    rel="noopener noreferrer"
                                    onClick={closeMenu}
                                >
                                    <span
                                        className="mx_TelematApps_icon"
                                        style={{ background: app.color ?? "#5c6470" }}
                                    >
                                        {app.icon ? <Icon path={app.icon} size={20} /> : app.name.charAt(0)}
                                    </span>
                                    {app.name}
                                </a>
                            );
                        })}
                    </div>
                </ContextMenu>
            )}
        </>
    );
}
