/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useState } from "react";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { isBirthdayToday } from "../../../telemat/birthdays";
import { type TelematSettings } from "../../../telemat/settings";
import { OPACITY, ornamentUrl, useIsDark, wallpaperOf, type WallpaperStrength } from "../../../telemat/wallpaper";

/** Today, and the next day once it comes, for a holiday's ornament to appear in a chat left open. */
function useToday(): Date {
    const [today, setToday] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => {
            setToday((before) => (before.getDate() === new Date().getDate() ? before : new Date()));
        }, 60_000);
        return () => clearInterval(timer);
    }, []);
    return today;
}

/** The ornament behind a chat's messages, if one is chosen. */
export function TelematWallpaper({ roomId }: { roomId: string }): JSX.Element | null {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const today = useToday();
    const room = settings.birthdays ? client.getRoom(roomId) : null;
    const id = wallpaperOf(settings, roomId, today, !!room && isBirthdayToday(room, settings));
    return id ? <OrnamentLayer id={id} strength={settings.wallpaper?.strength} /> : null;
}

function OrnamentLayer({ id, strength }: { id: string; strength?: WallpaperStrength }): JSX.Element {
    const isDark = useIsDark();
    return (
        <div
            className="mx_TelematWallpaper"
            aria-hidden
            style={{
                backgroundImage: `url("${ornamentUrl(id, isDark)}")`,
                opacity: OPACITY[strength ?? "medium"] ?? OPACITY.medium,
            }}
        />
    );
}
