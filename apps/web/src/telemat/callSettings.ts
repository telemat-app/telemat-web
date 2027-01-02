/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import { getTelematSettings, setTelematSetting, type TelematSettings } from "./settings";

/** What's changed in a call and not yet on the server, so that it holds at once. */
let unsaved: Partial<TelematSettings> = {};
let saving: Promise<void> = Promise.resolve();

export function callSettings(): TelematSettings {
    return { ...getTelematSettings(), ...unsaved };
}

export function saveCallSettings(changes: Partial<TelematSettings>, onFailure: () => void): void {
    unsaved = { ...unsaved, ...changes };
    saving = saving.then(async () => {
        try {
            for (const key of Object.keys(changes) as (keyof TelematSettings)[]) {
                await setTelematSetting(key, changes[key]);
            }
        } catch (e) {
            logger.warn("Couldn't save the call's settings", e);
            onFailure();
        }
        for (const key of Object.keys(changes) as (keyof TelematSettings)[]) {
            if (unsaved[key] === changes[key]) delete unsaved[key];
        }
    });
}

/** Whether the user's calls are summed up: only once they turned it on, and for as long as the server may help. */
export function wantsSummary(now = callSettings()): boolean {
    return now.server_assistant === true && now.call_summary === true;
}
