/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { SettingLevel } from "../../../../../settings/SettingLevel";
import { useIsPhone } from "../../../../../telemat/phone";
import SettingsFlag from "../../../elements/SettingsFlag";
import { SettingsSection } from "../../shared/SettingsSection";
import { SettingsSubsection } from "../../shared/SettingsSubsection";
import { TelematMessageSettings } from "../../TelematMessageSettings";
import { PhotoGroupDisplaySetting } from "../../TelematPhotoGroupDisplaySetting";
import SettingsTab from "../SettingsTab";

/** Settings → Chats: how messages are written, and what's shown of them. */
export default function TelematChatsUserSettingsTab(): JSX.Element {
    const isPhone = useIsPhone();
    return (
        <SettingsTab>
            <SettingsSection>
                <TelematMessageSettings />
                <SettingsSubsection heading="Writing" formWrap>
                    {!isPhone && (
                        <SettingsFlag
                            name="MessageComposerInput.ctrlEnterToSend"
                            level={SettingLevel.ACCOUNT}
                            label="Send with Ctrl + Enter, so Enter starts a new line"
                        />
                    )}
                    <SettingsFlag
                        name="MessageComposerInput.autoReplaceEmoji"
                        level={SettingLevel.ACCOUNT}
                        label="Turn :-) into an emoji"
                    />
                </SettingsSubsection>
                <SettingsSubsection heading="Photos and videos" formWrap>
                    <PhotoGroupDisplaySetting />
                    <SettingsFlag name="autoplayGifs" level={SettingLevel.ACCOUNT} label="Play GIFs by themselves" />
                    <SettingsFlag
                        name="autoplayVideo"
                        level={SettingLevel.ACCOUNT}
                        label="Play videos by themselves, without sound"
                    />
                </SettingsSubsection>
                <SettingsSubsection
                    heading="Link previews"
                    description="Telemat's server looks the page up, so it learns of the link."
                    formWrap
                >
                    <SettingsFlag
                        name="urlPreviewsEnabled"
                        level={SettingLevel.DEVICE}
                        label="Show previews of links"
                    />
                    <SettingsFlag
                        name="urlPreviewsEnabled_e2ee"
                        level={SettingLevel.DEVICE}
                        requires={["urlPreviewsEnabled"]}
                        label="Also in encrypted chats"
                    />
                </SettingsSubsection>
            </SettingsSection>
        </SettingsTab>
    );
}
