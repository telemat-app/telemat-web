/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";
import { Avatar, Button, Link, Menu, MenuItem, Separator, Text } from "@vector-im/compound-web";
import {
    ChatProblemIcon,
    DevicesIcon,
    DownloadIcon,
    HomeIcon,
    LockIcon,
    SettingsIcon,
    LinkIcon,
    PlusIcon,
    QrCodeIcon,
    TimeIcon,
    UserAddIcon,
    UserProfileIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import classNames from "classnames";

import styles from "./UserMenu.module.css";
import { useViewModel, type ViewModel } from "../../core/viewmodel";
import { useI18n } from "../../core/i18n/i18nContext";
import { type UserStatus } from "../../core/userStatus";
import { SetStatusView, type SetStatusViewModel } from "../../status/SetStatusView";

export interface UserMenuViewSnapshot {
    /**
     * Is the menu open or closed.
     */
    open: boolean;
    /**
     * Is the menu toggle expanded (avatar + displayname) or collapsed (avatar).
     */
    expanded: boolean;
    /**
     * Avatar URL for the user, if one is set.
     */
    avatarUrl?: string;
    /**
     * Should the avatar be visible.
     */
    showAvatar?: boolean;
    /**
     * Display name for the user.
     */
    displayName: string;
    /**
     * Matrix user ID for the user.
     */
    userId: string;
    /**
     * The user status to display, or undefined for no icon / status.
     */
    userStatus?: UserStatus;
    /**
     * Whether to show UI for user status.
     * Temporary while user status is in labs.
     * Default: true
     */
    showUserStatus?: boolean;
    /**
     * ViewModel for the set status view.
     */
    setStatusViewModel: SetStatusViewModel;
    /**
     * Telemat: the user's other Matrix accounts, signed in in this browser.
     */
    otherAccounts?: { userId: string; displayName: string }[];
    /**
     * A set of actions that the user can perform from the menu.
     */
    actions: Partial<{
        createAccount: boolean;
        signIn: boolean;
        openHomePage: boolean;
        /** Telemat: the messengers connected through the bridges. */
        openAccounts?: boolean;
        linkNewDevice: boolean;
        openSecurity: boolean;
        openFeedback: boolean;
        /** Telemat: for the server's admins, a link to make an account on it. */
        inviteToServer?: boolean;
        /** Telemat: the messages to be sent later, of every chat. */
        openScheduled?: boolean;
        /** Telemat: the user's QR code and link, for others to start a chat with them. */
        shareContact?: boolean;
        /** Telemat: adds it to the home screen, as an app. */
        install?: boolean;
        openSettings: boolean;
    }>;
}

export declare interface UserMenuViewActions {
    /**
     * Called when the menu is opened or closed.
     */
    setOpen: (open: boolean) => void;
    /**
     * Called to open the create new account view.
     */
    createAccount: () => void;
    /**
     * Called to open the sign in view.
     */
    signIn: () => void;
    /**
     * Called to change the view to the configured home page.
     */
    openHomePage: () => void;
    /**
     * Called to open Telemat's Messengers: the ones connected through the bridges.
     */
    openAccounts?: () => void;
    /**
     * Telemat: called to show another account in this tab.
     */
    switchAccount?: (userId: string) => void;
    /**
     * Telemat: called to sign in to one more account.
     */
    addAccount?: () => void;
    /**
     * Called to open the link new device flow.
     */
    linkNewDevice: () => void;
    /**
     * Called to open the security tab of the settings dialog.
     */
    openSecurity: () => void;
    /**
     * Called to open the feedback dialog.
     */
    openFeedback: () => void;
    /**
     * Telemat: called to make an invite link to the homeserver.
     */
    inviteToServer?: () => void;
    /**
     * Telemat: called to show the messages to be sent later.
     */
    openScheduled?: () => void;
    /**
     * Telemat: called to show the user's QR code and link.
     */
    shareContact?: () => void;
    /**
     * Telemat: called to add it to the home screen, as an app.
     */
    install?: () => void;
    /**
     * Called to open the settings dialog.
     */
    openSettings: () => void;
    /**
     * Called when the user clicks the button to clear their status.
     */
    clearStatus: () => void;
}

export type UserMenuViewProps = {
    vm: ViewModel<UserMenuViewSnapshot, UserMenuViewActions>;
    /**
     * Class name for the wrapper
     */
    className?: string;
};

export function UserMenuView({ vm, className }: UserMenuViewProps): JSX.Element {
    const {
        userId,
        displayName,
        avatarUrl,
        expanded,
        open,
        actions,
        showAvatar,
        userStatus,
        setStatusViewModel,
        showUserStatus = true,
        otherAccounts = [],
    } = useViewModel(vm);
    const { translate: _t } = useI18n();
    const trigger = (
        <button className={styles.triggerButton} aria-label={_t("menus|user_menu|title")} type="button">
            <div className={styles.avatarWrapper}>
                <Avatar
                    id={userId}
                    name={displayName}
                    type="round"
                    size="36px"
                    src={avatarUrl}
                    className={userStatus ? styles.avatarWithStatus : undefined}
                />
                {userStatus && (
                    <Text as="div" className={styles.iconStatusEmoji}>
                        {userStatus.emoji}
                    </Text>
                )}
            </div>
        </button>
    );

    // The menu should appear to the right of the avatar, over the displayname if the menu is expanded,
    // so the display name goes outside the menu block in a wrapper.
    return (
        <div className={classNames(styles.wrapper, className)}>
            <Menu
                open={open}
                showTitle={false}
                title={_t("menus|user_menu|title")}
                trigger={trigger}
                onOpenChange={vm.setOpen}
                align="start"
                side="right"
                className={styles.container}
            >
                <section className={classNames(styles.profile, styles.profilePrimary)}>
                    {showAvatar && <Avatar id={userId} name={displayName} type="round" size="64px" src={avatarUrl} />}
                    <Text
                        className={classNames(styles.displayname, styles.constrainedText)}
                        type="body"
                        size="lg"
                        weight="semibold"
                        as="span"
                    >
                        {displayName}
                    </Text>
                    {showUserStatus && <SetStatusView vm={setStatusViewModel} variant="menu" />}
                </section>
                <section className={classNames(styles.profile, styles.profileSecondary)}>
                    <Text
                        data-testid="userId"
                        size="md"
                        as="span"
                        type="body"
                        className={classNames(styles.userId, styles.constrainedText)}
                    >
                        {userId}
                    </Text>
                    {actions.createAccount && (
                        <Button
                            className={styles.createAccount}
                            size="md"
                            as="button"
                            kind="primary"
                            onClick={vm.createAccount}
                        >
                            {_t("menus|user_menu|create_an_account")}
                        </Button>
                    )}
                    {actions.signIn && (
                        <Text as="span" weight="medium">
                            {_t("menus|user_menu|got_an_account")}
                            <Link as="button" onClick={vm.signIn}>
                                {_t("menus|user_menu|sign_in")}
                            </Link>
                        </Text>
                    )}
                </section>
                {vm.switchAccount && vm.addAccount && (
                    <>
                        <Separator />
                        <section className={styles.actions}>
                            {otherAccounts.map((account) => (
                                <MenuItem
                                    key={account.userId}
                                    Icon={UserProfileIcon}
                                    label={account.displayName}
                                    onSelect={() => vm.switchAccount!(account.userId)}
                                    hideChevron
                                >
                                    <Text size="sm" as="span" className={styles.constrainedText}>
                                        {account.userId}
                                    </Text>
                                </MenuItem>
                            ))}
                            <MenuItem Icon={PlusIcon} label="Add Matrix account" onSelect={vm.addAccount} hideChevron />
                        </section>
                    </>
                )}
                <Separator />
                <section className={styles.actions}>
                    {actions.openHomePage && (
                        <MenuItem Icon={HomeIcon} label={_t("user_menu|open_home")} onSelect={vm.openHomePage} />
                    )}
                    {actions.openAccounts && vm.openAccounts && (
                        <MenuItem Icon={LinkIcon} label="Messengers" onSelect={vm.openAccounts} />
                    )}
                    {actions.openScheduled && vm.openScheduled && (
                        <MenuItem Icon={TimeIcon} label="Reminders and scheduled" onSelect={vm.openScheduled} />
                    )}
                    {actions.linkNewDevice && (
                        <MenuItem
                            Icon={DevicesIcon}
                            label={_t("user_menu|link_new_device")}
                            onSelect={vm.linkNewDevice}
                        />
                    )}
                    {actions.openSecurity && (
                        <MenuItem Icon={LockIcon} label={_t("user_menu|open_security")} onSelect={vm.openSecurity} />
                    )}
                    {actions.shareContact && vm.shareContact && (
                        <MenuItem Icon={QrCodeIcon} label="My QR code" onSelect={vm.shareContact} />
                    )}
                    {actions.inviteToServer && vm.inviteToServer && (
                        <MenuItem Icon={UserAddIcon} label="Invite to Telemat" onSelect={vm.inviteToServer} />
                    )}
                    {actions.install && vm.install && (
                        <MenuItem Icon={DownloadIcon} label="Install Telemat" onSelect={vm.install} />
                    )}
                    {actions.openFeedback && (
                        <MenuItem
                            Icon={ChatProblemIcon}
                            label="Report a bug or suggest a feature"
                            onSelect={vm.openFeedback}
                        />
                    )}
                    {actions.openSettings && (
                        <MenuItem
                            Icon={SettingsIcon}
                            label={_t("user_menu|open_settings")}
                            onSelect={vm.openSettings}
                        />
                    )}
                </section>
            </Menu>
            {expanded && (
                <Text type="heading" size="sm" as="span" weight="semibold" className={styles.displayName}>
                    {displayName}
                </Text>
            )}
        </div>
    );
}
