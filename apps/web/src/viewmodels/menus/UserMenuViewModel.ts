/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { BaseViewModel, type UserMenuSnapshot, type UserMenuViewActions } from "@element-hq/web-shared-components";
import { logger } from "matrix-js-sdk/src/logger";

import { type OwnProfileStore } from "../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../stores/AsyncStore";
import type { MatrixDispatcher } from "../../dispatcher/dispatcher";
import Modal from "../../Modal";
import { Action } from "../../dispatcher/actions";
import { UserTab } from "../../components/views/dialogs/UserTab";
import TelematFeedbackDialog from "../../components/views/dialogs/TelematFeedbackDialog";
import { showScheduledMessages } from "../../components/views/dialogs/TelematScheduledMessagesDialog";
import TelematInviteDialog from "../../components/views/dialogs/TelematInviteDialog";
import { ShareDialog } from "../../components/views/dialogs/ShareDialog";
import { makeUserPermalink } from "../../utils/permalinks/Permalinks";
import { installWay, subscribeToInstall } from "../../telemat/install";
import { install } from "../../telemat/showInstall";
import { canInviteToServer } from "../../telemat/serverInvites";
import { getHomePageUrl } from "../../utils/pages";
import SdkConfig from "../../SdkConfig";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { clearAllUserStatus } from "../../utils/userStatus";
import { type SetStatusViewModel, UserMenuSetStatusViewModel } from "../status/SetStatusViewModel";
import SettingsStore from "../../settings/SettingsStore";
import { addAccount, otherAccounts, rememberAccount, switchToAccount } from "../../utils/TabStorage";

// Matches maximum size of an avatar in the UserMenu
const AVATAR_PX = 88;

interface UserMenuViewModelProps {
    ownProfileStore: OwnProfileStore;
}

export class UserMenuViewModel
    extends BaseViewModel<UserMenuSnapshot, UserMenuViewModelProps>
    implements UserMenuViewActions
{
    public readonly setStatusVm: SetStatusViewModel;
    private readonly unsubscribeFromInstall: () => void;
    private static computeSnapshot(
        client: MatrixClient,
        ownProfileStore: OwnProfileStore,
        isPanelCollapsed: boolean,
    ): UserMenuSnapshot {
        const hasHomePage = !!getHomePageUrl(SdkConfig.get(), client);
        const isAuthenticated = !client.isGuest();
        const userId = client.getSafeUserId();
        const displayName = ownProfileStore.displayName || userId;
        const avatarUrl = ownProfileStore.getHttpAvatarUrl(AVATAR_PX) ?? undefined;

        const setStatusViewModel = new UserMenuSetStatusViewModel({
            client,
            ownProfileStore,
        });

        if (isAuthenticated) rememberAccount(userId, displayName);
        return {
            open: false,
            otherAccounts: isAuthenticated ? otherAccounts() : [],
            userId,
            displayName,
            avatarUrl,
            expanded: !isPanelCollapsed,
            showAvatar: isAuthenticated,
            userStatus: ownProfileStore.userStatus,
            showUserStatus: SettingsStore.getValue("feature_user_status") && isAuthenticated,
            setStatusViewModel,
            actions: {
                createAccount: !isAuthenticated,
                signIn: !isAuthenticated,
                openHomePage: hasHomePage,
                linkNewDevice: isAuthenticated,
                openSecurity: isAuthenticated,
                openAccounts: isAuthenticated,
                // Telemat: bug reports and ideas go to the homeserver's admins.
                openFeedback: true,
                openScheduled: isAuthenticated,
                shareContact: isAuthenticated,
                // Telemat: where the browser can add it to the home screen, and it isn't there yet.
                install: installWay() !== null,
                openSettings: true,
            },
        };
    }

    public constructor(
        props: UserMenuViewModelProps,
        private readonly dispatcher: MatrixDispatcher,
        private readonly client: MatrixClient,
        isPanelCollapsed: boolean,
    ) {
        super(props, UserMenuViewModel.computeSnapshot(client, props.ownProfileStore, isPanelCollapsed));
        this.setStatusVm = new UserMenuSetStatusViewModel({ client, ownProfileStore: props.ownProfileStore });
        props.ownProfileStore.on(UPDATE_EVENT, this.recalculateProfile);
        if (!client.isGuest()) void this.offerInvites();
        this.unsubscribeFromInstall = subscribeToInstall(() =>
            this.snapshot.merge({ actions: { ...this.snapshot.current.actions, install: installWay() !== null } }),
        );
    }

    /** Telemat: the server's admins can invite people to it. */
    private async offerInvites(): Promise<void> {
        if (!(await canInviteToServer(this.client))) return;
        this.snapshot.merge({ actions: { ...this.snapshot.current.actions, inviteToServer: true } });
    }

    public dispose(): void {
        this.unsubscribeFromInstall();
        this.props.ownProfileStore.off(UPDATE_EVENT, this.recalculateProfile);
        this.setStatusVm.dispose();
        super.dispose();
    }

    public readonly recalculateProfile = (): void => {
        const displayName = this.props.ownProfileStore.displayName || this.snapshot.current.userId;
        const avatarUrl = this.props.ownProfileStore.getHttpAvatarUrl(AVATAR_PX) ?? undefined;
        const userStatus = this.props.ownProfileStore.userStatus;
        this.snapshot.merge({ displayName, avatarUrl, userStatus });
        if (!this.client.isGuest()) rememberAccount(this.snapshot.current.userId, displayName);
    };

    /** Telemat: shows another account in this tab. It starts from its own cache, so it's there at once. */
    public readonly switchAccount = (userId: string): void => {
        this.setOpen(false);
        switchToAccount(userId);
    };

    /** Telemat: signs in to one more account, in this tab. The others stay signed in. */
    public readonly addAccount = (): void => {
        this.setOpen(false);
        addAccount();
    };

    public readonly setOpen = (isOpen: boolean): void => {
        if (isOpen) {
            // Accounts signed in or out in the other tabs since.
            if (!this.client.isGuest())
                rememberAccount(this.snapshot.current.userId, this.snapshot.current.displayName);
            this.snapshot.merge({ open: isOpen, otherAccounts: this.client.isGuest() ? [] : otherAccounts() });
            return;
        }
        this.snapshot.merge({ open: isOpen });
    };

    public readonly setExpanded = (expanded: boolean): void => {
        this.snapshot.merge({ expanded });
    };

    public readonly createAccount = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({ action: "start_registration" });
    };

    public readonly signIn = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({ action: "start_login" });
    };

    public readonly openHomePage = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({ action: Action.ViewHomePage });
    };

    public readonly openFeedback = (): void => {
        this.setOpen(false);
        Modal.createDialog(TelematFeedbackDialog);
    };

    /** Telemat: the messages to be sent later, of every chat. */
    public readonly openScheduled = (): void => {
        this.setOpen(false);
        showScheduledMessages();
    };

    /** Telemat: the user's own QR code and link, for others to start a chat with them. */
    public readonly shareContact = (): void => {
        this.setOpen(false);
        Modal.createDialog(ShareDialog, {
            target: new URL(makeUserPermalink(this.client.getSafeUserId())),
            customTitle: "My QR code",
        });
    };

    /** Telemat: adds it to the home screen, as an app. */
    public readonly install = (): void => {
        this.setOpen(false);
        install();
    };

    public readonly inviteToServer = (): void => {
        this.setOpen(false);
        Modal.createDialog(TelematInviteDialog);
    };

    public readonly linkNewDevice = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({
            action: Action.ViewUserSettings,
            initialTabId: UserTab.SessionManager,
            props: { showMsc4108QrCode: true },
        });
    };

    /** Telemat: Messengers, the ones connected through the bridges (not the Matrix accounts, above them in the menu). */
    public readonly openAccounts = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({
            action: Action.ViewUserSettings,
            initialTabId: UserTab.Accounts,
        });
    };

    public readonly openSecurity = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({
            action: Action.ViewUserSettings,
            initialTabId: UserTab.Security,
        });
    };

    public readonly openSettings = (): void => {
        this.setOpen(false);
        this.dispatcher.dispatch({
            action: Action.ViewUserSettings,
        });
    };

    public readonly clearStatus = (): void => {
        this.setOpen(false);
        clearAllUserStatus(this.client).catch((err) => {
            logger.warn("Failed to clear user status", err);
        });
    };
}
