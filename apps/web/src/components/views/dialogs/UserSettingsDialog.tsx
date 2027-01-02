/*
Copyright 2024 New Vector Ltd.
Copyright 2019-2024 The Matrix.org Foundation C.I.C.
Copyright 2019 New Vector Ltd

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { ClientEvent, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { Toast } from "@vector-im/compound-web";
import React, { type JSX, useState } from "react";
import ChatIcon from "@vector-im/compound-design-tokens/assets/web/icons/chat";
import VideoCallIcon from "@vector-im/compound-design-tokens/assets/web/icons/video-call";
import DevicesIcon from "@vector-im/compound-design-tokens/assets/web/icons/devices";
import VisibilityOnIcon from "@vector-im/compound-design-tokens/assets/web/icons/visibility-on";
import NotificationsIcon from "@vector-im/compound-design-tokens/assets/web/icons/notifications";
import PreferencesIcon from "@vector-im/compound-design-tokens/assets/web/icons/preferences";
import KeyboardIcon from "@vector-im/compound-design-tokens/assets/web/icons/keyboard";
import KeyIcon from "@vector-im/compound-design-tokens/assets/web/icons/key";
import SidebarIcon from "@vector-im/compound-design-tokens/assets/web/icons/sidebar";
import MicOnIcon from "@vector-im/compound-design-tokens/assets/web/icons/mic-on";
import LockIcon from "@vector-im/compound-design-tokens/assets/web/icons/lock";
import LabsIcon from "@vector-im/compound-design-tokens/assets/web/icons/labs";
import BlockIcon from "@vector-im/compound-design-tokens/assets/web/icons/block";
import HelpIcon from "@vector-im/compound-design-tokens/assets/web/icons/help";
import DarkModeIcon from "@vector-im/compound-design-tokens/assets/web/icons/dark-mode";
import ExtensionsIcon from "@vector-im/compound-design-tokens/assets/web/icons/extensions";
import { ToastContext, useActiveToast } from "@element-hq/web-shared-components";

import TabbedView, { Tab, useActiveTabWithDefault, usePhoneTabs } from "../../structures/TabbedView";
import { _t } from "../../../languageHandler";
import { type ScreenName } from "../../../PosthogTrackers";
import { OwnProfileStore } from "../../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../../stores/AsyncStore";
import BaseAvatar from "../avatars/BaseAvatar";
import AccountUserSettingsTab from "../settings/tabs/user/AccountUserSettingsTab";
import LabsUserSettingsTab from "../settings/tabs/user/LabsUserSettingsTab";
import AppearanceUserSettingsTab from "../settings/tabs/user/AppearanceUserSettingsTab";
import SecurityUserSettingsTab from "../settings/tabs/user/SecurityUserSettingsTab";
import NotificationUserSettingsTab from "../settings/tabs/user/NotificationUserSettingsTab";
import PreferencesUserSettingsTab from "../settings/tabs/user/PreferencesUserSettingsTab";
import VoiceUserSettingsTab from "../settings/tabs/user/VoiceUserSettingsTab";
import HelpUserSettingsTab from "../settings/tabs/user/HelpUserSettingsTab";
import MjolnirUserSettingsTab from "../settings/tabs/user/MjolnirUserSettingsTab";
import { UIFeature } from "../../../settings/UIFeature";
import BaseDialog from "./BaseDialog";
import SidebarUserSettingsTab from "../settings/tabs/user/SidebarUserSettingsTab";
import KeyboardUserSettingsTab from "../settings/tabs/user/KeyboardUserSettingsTab";
import SessionManagerTab from "../settings/tabs/user/SessionManagerTab";
import CalmUserSettingsTab from "../settings/tabs/user/CalmUserSettingsTab";
import AccountsUserSettingsTab from "../settings/tabs/user/AccountsUserSettingsTab";
import TelematChatsUserSettingsTab from "../settings/tabs/user/TelematChatsUserSettingsTab";
import TelematLanguagesUserSettingsTab from "../settings/tabs/user/TelematLanguagesUserSettingsTab";
import { UserTab } from "./UserTab";
import { ModuleApi } from "../../../modules/Api";
import { type NonEmptyArray } from "../../../@types/common";
import { SDKContext } from "../../../contexts/SDKContext";
import { type SDKContextClass } from "../../../contexts/SDKContextClass";
import { useSettingValue } from "../../../hooks/useSettings";
import {
    NoChange,
    useEventEmitterAsyncState,
    useEventEmitterState,
    type AsyncStateCallbackResult,
} from "../../../hooks/useEventEmitter";
import { EncryptionUserSettingsTab, type State } from "../settings/tabs/user/EncryptionUserSettingsTab";
import { useOwnDevices } from "../settings/devices/useOwnDevices";
import { useDehydrationSupported } from "../settings/useDehydrationSupported";

interface IProps {
    initialTabId?: UserTab;
    showMsc4108QrCode?: boolean;
    /*
     * If true, the Account tab's status control starts in custom status mode,
     * ready for the user to enter a custom status.
     */
    startCustomStatus?: boolean;
    /*
     * The initial state of the Encryption tab.
     * If undefined, the default state is used ("loading").
     */
    initialEncryptionState?: State;
    sdkContext: SDKContextClass;
    onFinished(this: void): void;
}

export default function UserSettingsDialog(props: IProps): JSX.Element {
    const voipEnabled = useSettingValue(UIFeature.Voip);
    const mjolnirEnabled = useSettingValue("feature_mjolnir");
    // store these props in state as changing tabs back and forth should clear them
    const [showMsc4108QrCode, setShowMsc4108QrCode] = useState(props.showMsc4108QrCode);
    const [initialEncryptionState, setInitialEncryptionState] = useState(props.initialEncryptionState);
    const [startCustomStatus, setStartCustomStatus] = useState(props.startCustomStatus);
    const dehydrationSupported = useDehydrationSupported(props.sdkContext.client!);
    const { dehydratedDeviceId } = useOwnDevices(props.sdkContext.client!);

    // If the user doesn't have Recovery set up (no default Secret Storage key),
    // we show an indicator on the Encryption tab.
    const showSetupRecoveryIndicator = useEventEmitterAsyncState(
        props.sdkContext.client,
        ClientEvent.AccountData,
        async (event?: MatrixEvent): AsyncStateCallbackResult<boolean> => {
            if (event === undefined || event.getType() === "m.secret_storage.default_key") {
                const client = props.sdkContext.client;
                if (!client) {
                    return false;
                }

                return !(await client.secretStorage.getDefaultKeyId());
            }
            return new NoChange();
        },
        [],
        false,
    );

    const showEnableDehydrationIndicator = dehydrationSupported && dehydratedDeviceId === null;
    const showEncryptionIndicator = showSetupRecoveryIndicator || showEnableDehydrationIndicator;

    // Telemat: the same groups and words as in Telemat for Android. What only a few need is opened from "Advanced".
    const ownPhoto = useEventEmitterState(OwnProfileStore.instance, UPDATE_EVENT, () =>
        OwnProfileStore.instance.getHttpAvatarUrl(64),
    );
    const ownUserId = props.sdkContext.client!.getSafeUserId();
    const ownName = OwnProfileStore.instance.displayName || ownUserId;
    const getTabs = (): NonEmptyArray<Tab<UserTab>> => {
        const tab = (
            group: string | undefined,
            id: UserTab,
            label: string,
            icon: JSX.Element,
            body: JSX.Element,
            screenName?: ScreenName,
            { labelClassName, isHidden }: { labelClassName?: string; isHidden?: boolean } = {},
        ): Tab<UserTab> =>
            new Tab(id, label as TranslationKey, icon, body, screenName, labelClassName, group, isHidden);

        const tabs: Tab<UserTab>[] = [
            tab(
                undefined,
                UserTab.Account,
                ownName,
                <BaseAvatar size="32px" name={ownName} idName={ownUserId} url={ownPhoto} />,
                <AccountUserSettingsTab closeSettingsFn={props.onFinished} startCustomStatus={startCustomStatus} />,
                "UserSettingsGeneral",
                { labelClassName: "mx_TelematOwnProfile" },
            ),
            tab(undefined, UserTab.Accounts, "Messengers", <ExtensionsIcon />, <AccountsUserSettingsTab />),
            tab(
                "Chats",
                UserTab.Appearance,
                "Appearance",
                <VisibilityOnIcon />,
                <AppearanceUserSettingsTab />,
                "UserSettingsAppearance",
            ),
            tab("Chats", UserTab.Calm, "Calm", <DarkModeIcon />, <CalmUserSettingsTab />),
            tab("Chats", UserTab.Chats, "Messages and media", <ChatIcon />, <TelematChatsUserSettingsTab />),
            tab("Chats", UserTab.Languages, "Voice and languages", <MicOnIcon />, <TelematLanguagesUserSettingsTab />),
            tab(
                "Notifications and privacy",
                UserTab.Notifications,
                "Notifications",
                <NotificationsIcon />,
                <NotificationUserSettingsTab />,
                "UserSettingsNotifications",
            ),
            tab(
                "Notifications and privacy",
                UserTab.Security,
                "Privacy",
                <LockIcon />,
                <SecurityUserSettingsTab />,
                "UserSettingsSecurityPrivacy",
            ),
            tab(
                "Notifications and privacy",
                UserTab.Encryption,
                "Chat backup and encryption",
                <KeyIcon />,
                <EncryptionUserSettingsTab
                    initialState={initialEncryptionState}
                    dehydrationSupported={dehydrationSupported}
                    dehydratedDeviceId={dehydratedDeviceId}
                />,
                "UserSettingsEncryption",
                { labelClassName: showEncryptionIndicator ? "mx_SettingsDialog_tabLabelsAlert" : undefined },
            ),
            tab(
                "Devices",
                UserTab.SessionManager,
                "Your devices",
                <DevicesIcon />,
                <SessionManagerTab showMsc4108QrCode={showMsc4108QrCode} />,
            ),
        ];
        if (voipEnabled) {
            tabs.push(
                tab(
                    "Devices",
                    UserTab.Voice,
                    "Microphone and camera",
                    <VideoCallIcon />,
                    <VoiceUserSettingsTab />,
                    "UserSettingsVoiceVideo",
                ),
            );
        }
        tabs.push(
            tab(
                "More",
                UserTab.Help,
                "Help and what's new",
                <HelpIcon />,
                <HelpUserSettingsTab moduleApi={ModuleApi.instance} />,
                "UserSettingsHelpAbout",
            ),
            tab(
                "More",
                UserTab.Preferences,
                "Advanced",
                <PreferencesIcon />,
                <PreferencesUserSettingsTab />,
                "UserSettingsPreferences",
            ),
            tab(
                "More",
                UserTab.Keyboard,
                "Keyboard shortcuts",
                <KeyboardIcon />,
                <KeyboardUserSettingsTab />,
                "UserSettingsKeyboard",
                { isHidden: true },
            ),
            tab(
                "More",
                UserTab.Sidebar,
                "Tabs beside the chats",
                <SidebarIcon />,
                <SidebarUserSettingsTab />,
                "UserSettingsSidebar",
                { isHidden: true },
            ),
            tab("More", UserTab.Labs, "Labs", <LabsIcon />, <LabsUserSettingsTab />, "UserSettingsLabs", {
                isHidden: true,
            }),
        );
        if (mjolnirEnabled) {
            tabs.push(
                tab(
                    "More",
                    UserTab.Mjolnir,
                    "Ignored people",
                    <BlockIcon />,
                    <MjolnirUserSettingsTab />,
                    "UserSettingMjolnir",
                ),
            );
        }
        return tabs as NonEmptyArray<Tab<UserTab>>;
    };

    const [activeTabId, _setActiveTabId] = useActiveTabWithDefault(getTabs(), UserTab.Account, props.initialTabId);
    const phoneTabs = usePhoneTabs(!props.initialTabId);
    const setActiveTabId = (tabId: UserTab): void => {
        _setActiveTabId(tabId);
        // Clear these so switching away from the tab and back to it will not show the QR code again
        setShowMsc4108QrCode(false);
        setInitialEncryptionState(undefined);
        setStartCustomStatus(false);
    };

    const [activeToast, toastRack] = useActiveToast();

    return (
        // XXX: SDKContext is provided within the LoggedInView subtree.
        // Modals function outside the MatrixChat React tree, so sdkContext is reprovided here to simulate that.
        // The longer term solution is to move our ModalManager into the React tree to inherit contexts properly.
        <SDKContext.Provider value={props.sdkContext}>
            <ToastContext.Provider value={toastRack}>
                <BaseDialog
                    className="mx_UserSettingsDialog"
                    hasCancel={true}
                    onFinished={props.onFinished}
                    title={
                        phoneTabs?.listOpen
                            ? _t("common|settings")
                            : activeTabId === UserTab.Account
                              ? "Your profile"
                              : getTabs().find(({ id }) => id === activeTabId)?.label
                    }
                    titleClass="mx_UserSettingsDialog_title"
                >
                    <div className="mx_SettingsDialog_content">
                        <TabbedView
                            tabs={getTabs()}
                            activeTabId={activeTabId}
                            screenName="UserSettings"
                            onChange={setActiveTabId}
                            responsive={true}
                            phoneTabs={phoneTabs}
                        />
                    </div>
                    <div className="mx_SettingsDialog_toastContainer">
                        {activeToast && <Toast>{activeToast}</Toast>}
                    </div>
                </BaseDialog>
            </ToastContext.Provider>
        </SDKContext.Provider>
    );
}
