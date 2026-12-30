/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import SettingsStore from "../settings/SettingsStore";

/** The accent colours, as in Telemat for Android; the colours themselves are in _telemat.pcss. */
export const ACCENTS = ["blue", "green", "purple", "mono"] as const;
export type Accent = (typeof ACCENTS)[number];

function applyAccent(): void {
    document.documentElement.dataset.accent = SettingsStore.getValue("Telemat.accent");
}

/** Colours the app in the chosen accent, now and when it changes. */
export function watchAccent(): void {
    applyAccent();
    SettingsStore.watchSetting("Telemat.accent", null, applyAccent);
}
