/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// The colours of the messengers the bridges connect, for their inbox badges.
const COLORS: Record<string, string> = {
    telegram: "#2AABEE",
    whatsapp: "#25D366",
    instagram: "#E1306C",
    messenger: "#0084FF",
    facebook: "#0866FF",
    signal: "#3A76F0",
    discord: "#5865F2",
    slack: "#4A154B",
    matrix: "#0b8a6a",
};

/** The base network of an inbox name, e.g. "Instagram · alice" -> "instagram". */
function baseNetwork(name: string): string {
    return name.split(" · ")[0].toLowerCase().replace(/^facebook /, "");
}

/** The colour of a messenger's badge. */
export function networkColor(name: string): string {
    const known = COLORS[baseNetwork(name)];
    if (known) return known;
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return `hsl(${Math.abs(hash) % 360}, 55%, 45%)`;
}

/** The letter on a messenger's badge. */
export function networkInitial(name: string): string {
    return baseNetwork(name).charAt(0).toUpperCase();
}
