/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { saveAs } from "file-saver";

/** The key is 48 letters and digits, shown in groups of four. */
const KEY = /\bE[1-9A-HJ-NP-Za-km-z]{3}(?:[ \t]?[1-9A-HJ-NP-Za-km-z]{4}){11}\b/;

/** A file nobody has to wonder about when they find it in a year. */
export function recoveryKeyFileText(userId: string, recoveryKey: string): string {
    return [
        "Telemat recovery key",
        "",
        `Account: ${userId}`,
        `Key: ${recoveryKey}`,
        "",
        "It opens your encrypted chats on a new phone or computer. Sign in, choose the recovery key and pick this file",
        "or paste the key. Keep it to yourself: with your account and this key, your chats can be read.",
        "",
    ].join("\n");
}

export function saveRecoveryKeyFile(userId: string, recoveryKey: string): void {
    const blob = new Blob([recoveryKeyFileText(userId, recoveryKey)], { type: "text/plain;charset=utf-8" });
    saveAs(blob, `Telemat recovery key ${userId.replace(/[^\w.@-]+/g, "_")}.txt`);
}

/** The key in such a file, or in any note it was pasted into. */
export function findRecoveryKey(text: string): string | undefined {
    return KEY.exec(text)?.[0];
}
