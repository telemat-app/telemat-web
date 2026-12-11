/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { MatrixClientPeg } from "../MatrixClientPeg";

/** Telemat's settings that follow the account to every device and app (telemat-server docs/FORMAT.md). */
const SETTINGS_TYPE = "app.telemat.settings";

export interface TelematSettings {
    /** Send voice messages with their transcript as a second message. */
    send_voice_transcript?: boolean;
    /** How albums are shown. */
    photo_groups?: "auto" | "gallery" | "collapsed";
}

export function getTelematSettings(): TelematSettings {
    // A type the js-sdk doesn't know, so it's looked up untyped.
    const event = MatrixClientPeg.get()?.getAccountData(SETTINGS_TYPE as never);
    return (event?.getContent() as TelematSettings | undefined) ?? {};
}

export async function setTelematSetting<K extends keyof TelematSettings>(key: K, value: TelematSettings[K]): Promise<void> {
    const content = { ...getTelematSettings(), [key]: value };
    await MatrixClientPeg.safeGet().setAccountData(SETTINGS_TYPE as never, content as never);
}
