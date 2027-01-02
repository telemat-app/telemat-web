/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { SettingsSection } from "../../shared/SettingsSection";
import { SettingsSubsection } from "../../shared/SettingsSubsection";
import { TelematAssistantSettings } from "../../TelematAssistantSettings";
import { TelematTranscriptionSettings } from "../../TelematTranscriptionSettings";
import SettingsTab from "../SettingsTab";
import { LanguageSection, SpellCheckSection } from "./PreferencesUserSettingsTab";

/** Settings → Voice and languages: what the server writes down and translates, and the app's own language. */
export default function TelematLanguagesUserSettingsTab(): JSX.Element {
    return (
        <SettingsTab>
            <SettingsSection>
                <TelematTranscriptionSettings />
                <TelematAssistantSettings />
                <SettingsSubsection heading="Language of the app" formWrap>
                    <LanguageSection />
                    <SpellCheckSection />
                </SettingsSubsection>
            </SettingsSection>
        </SettingsTab>
    );
}
