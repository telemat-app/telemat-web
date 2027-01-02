/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type JSX, useEffect, useState } from "react";
import classNames from "classnames";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import { isBirthdayToday } from "../../../telemat/birthdays";
import { type TelematSettings } from "../../../telemat/settings";
import { OPACITY, ornamentUrl, useIsDark, wallpaperOf, type WallpaperStrength } from "../../../telemat/wallpaper";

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

/** Those shown before, which the browser has at once. */
const loaded = new Set<string>();

/** The ornament behind a chat's messages, if one is chosen. */
export function TelematWallpaper({ roomId }: { roomId: string }): JSX.Element | null {
    const client = useMatrixClientContext();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const now = useHour();
    const room = settings.birthdays ? client.getRoom(roomId) : null;
    const id = wallpaperOf(settings, roomId, now, !!room && isBirthdayToday(room, settings));
    return <OrnamentLayer id={id} strength={settings.wallpaper?.strength} />;
}

/** A patch of the ornament of all chats on the main page: above the chats, or behind the home page. */
export function TelematWallpaperPatch({ className }: { className: string }): JSX.Element {
    const settings = useAccountData<TelematSettings>(useMatrixClientContext(), "app.telemat.settings" as never);
    const id = wallpaperOf(settings, undefined, useHour());
    return <OrnamentLayer id={id} strength={settings.wallpaper?.strength} className={className} />;
}

/** Lets the styles draw a patch of the same ornament behind the titles of dialogs and of the panel on the right. */
export function TelematWallpaperInStyles(): null {
    const settings = useAccountData<TelematSettings>(useMatrixClientContext(), "app.telemat.settings" as never);
    const isDark = useIsDark();
    const id = wallpaperOf(settings, undefined, useHour());
    const url = id && ornamentUrl(id, isDark);
    const opacity = OPACITY[settings.wallpaper?.strength ?? "medium"] ?? OPACITY.medium;
    useEffect(() => {
        const { style } = document.documentElement;
        // The address is read from the stylesheet's folder otherwise.
        if (url) style.setProperty("--telemat-ornament", `url("${new URL(url, document.baseURI).href}")`);
        else style.removeProperty("--telemat-ornament");
        style.setProperty("--telemat-ornament-opacity", String(opacity));
        return () => {
            style.removeProperty("--telemat-ornament");
            style.removeProperty("--telemat-ornament-opacity");
        };
    }, [url, opacity]);
    return null;
}

interface LayerProps {
    id?: string;
    strength?: WallpaperStrength;
    className?: string;
}

/** The ornament, which fades in once it's there, and over the one before. */
function OrnamentLayer({ id, strength, className }: LayerProps): JSX.Element {
    const isDark = useIsDark();
    const url = id && ornamentUrl(id, isDark);
    const [shown, setShown] = useState(url && loaded.has(url) ? url : undefined);
    const [before, setBefore] = useState<string>();
    useEffect(() => {
        let isCurrent = true;
        const show = (): void => {
            if (!isCurrent) return;
            if (url) loaded.add(url);
            setShown((was) => {
                if (was !== url) setBefore(was);
                return url;
            });
        };
        if (!url || loaded.has(url)) show();
        else {
            const image = new Image();
            image.src = url;
            image.decode().then(show, show);
        }
        return () => {
            isCurrent = false;
        };
    }, [url]);

    const layer = (url: string, state: string): JSX.Element => (
        <div
            key={url}
            className={classNames("mx_TelematWallpaper", className, `mx_TelematWallpaper_${state}`)}
            aria-hidden
            onAnimationEnd={state === "out" ? () => setBefore(undefined) : undefined}
            style={
                {
                    "backgroundImage": `url("${url}")`,
                    "--telemat-ornament-opacity": OPACITY[strength ?? "medium"] ?? OPACITY.medium,
                } as CSSProperties
            }
        />
    );
    return (
        <>
            {before && before !== shown && layer(before, "out")}
            {shown && layer(shown, "in")}
        </>
    );
}
