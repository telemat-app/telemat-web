/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { isBirthdayToday } from "../../../telemat/birthdays";
import { type TelematSettings } from "../../../telemat/settings";
import {
    groundOf,
    OPACITY,
    ornamentUrl,
    useIsDark,
    wallpaperOf,
    type WallpaperStrength,
} from "../../../telemat/wallpaper";

/** The time, updated every hour, for the next ornament or a holiday's to appear in a chat left open. */
function useHour(): Date {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => {
            setNow((before) => (before.getHours() === new Date().getHours() ? before : new Date()));
        }, 60_000);
        return () => clearInterval(timer);
    }, []);
    return now;
}

/** The ornament behind a chat's messages, if one is chosen. */
export function TelematWallpaper({ roomId }: { roomId: string }): JSX.Element | null {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const now = useHour();
    const room = settings.birthdays ? client.getRoom(roomId) : null;
    const id = wallpaperOf(settings, roomId, now, !!room && isBirthdayToday(room, settings));
    return id ? <OrnamentLayer id={id} strength={settings.wallpaper?.strength} /> : null;
}

function OrnamentLayer({ id, strength }: { id: string; strength?: WallpaperStrength }): JSX.Element {
    const isDark = useIsDark();
    const ref = useRef<HTMLDivElement>(null);
    const ground = groundOf(id, isDark) ?? "";
    // The chat's header and its message box stand on the same colour.
    useLayoutEffect(() => {
        const chat = ref.current?.closest<HTMLElement>(".mx_RoomView");
        chat?.style.setProperty("--telemat-ground", ground);
        return () => void chat?.style.removeProperty("--telemat-ground");
    }, [ground]);
    return (
        <div
            ref={ref}
            className="mx_TelematWallpaper"
            aria-hidden
            style={{
                backgroundImage: `url("${ornamentUrl(id, isDark)}")`,
                opacity: OPACITY[strength ?? "medium"] ?? OPACITY.medium,
            }}
        />
    );
}
