/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import { useSettingValue } from "../../../hooks/useSettings";
import { _t } from "../../../languageHandler";
import { SettingLevel } from "../../../settings/SettingLevel";
import SettingsStore from "../../../settings/SettingsStore";
import { ACCENTS, type Accent } from "../../../telemat/accent";
import { SettingsSubsection } from "./shared/SettingsSubsection";

const LABELS: Record<Accent, () => string> = {
    blue: () => _t("settings|appearance|accent_blue"),
    green: () => _t("settings|appearance|accent_green"),
    purple: () => _t("settings|appearance|accent_purple"),
    mono: () => _t("settings|appearance|accent_mono"),
};

/** Telemat: the colour of the buttons, links, badges and own messages. */
export function TelematAccentPanel(): JSX.Element {
    const current = useSettingValue("Telemat.accent");
    return (
        <SettingsSubsection heading={_t("settings|appearance|accent")}>
            <div className="mx_TelematAccentPanel" role="radiogroup" aria-label={_t("settings|appearance|accent")}>
                {ACCENTS.map((accent) => (
                    <label key={accent} className="mx_TelematAccentPanel_choice">
                        <input
                            type="radio"
                            name="telemat_accent"
                            value={accent}
                            checked={accent === current}
                            onChange={() =>
                                void SettingsStore.setValue("Telemat.accent", null, SettingLevel.DEVICE, accent)
                            }
                        />
                        <span className="mx_TelematAccentPanel_colour" data-colour={accent} />
                        {LABELS[accent]()}
                    </label>
                ))}
            </div>
        </SettingsSubsection>
    );
}
