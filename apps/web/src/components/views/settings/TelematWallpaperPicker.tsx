/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { ChatFilter } from "@vector-im/compound-web";

import { useMatrixClientContext } from "../../../contexts/MatrixClientContext";
import { useAccountData } from "../../../hooks/useAccountData";
import Modal from "../../../Modal";
import { personName } from "../../../telemat/people";
import { type TelematSettings } from "../../../telemat/settings";
import { snackbar } from "../../../telemat/snackbar";
import {
    chooseWallpaper,
    currentOrnament,
    DEFAULT_ORNAMENT,
    holidayOrnament,
    OPACITY,
    type Ornament,
    ORNAMENTS,
    ornamentUrl,
    setChatWallpaper,
    setWallpaper,
    useIsDark,
    type WallpaperStrength,
} from "../../../telemat/wallpaper";
import BaseDialog from "../dialogs/BaseDialog";
import { SettingsSubsection } from "./shared/SettingsSubsection";

const STRENGTHS: [WallpaperStrength, string][] = [
    ["soft", "Soft"],
    ["medium", "Medium"],
    ["rich", "Rich"],
];

interface PickerProps {
    /** The chats to choose it for, those with one person; all chats if there are none. */
    roomIds?: string[];
}

/** Saves, or says that it failed. */
const save = (work: Promise<void>): void =>
    void work.catch(() => snackbar.show({ text: "Couldn't save it. Check your connection and try again." }));

function Picker({ roomIds }: PickerProps): JSX.Element {
    const settings = useAccountData<TelematSettings>(useMatrixClientContext(), "app.telemat.settings" as never);
    const isDark = useIsDark();
    const { wallpaper } = settings;
    const strength = wallpaper?.strength ?? "medium";
    const selected = roomIds ? settings.chat_wallpapers?.[roomIds[0]] : (wallpaper?.id ?? DEFAULT_ORNAMENT);
    const pick = (id: string | undefined): void =>
        save(roomIds ? setChatWallpaper(roomIds, id) : chooseWallpaper(id ?? "none"));

    const choice = (id: string | undefined, title: string, about: string, preview?: ReactNode): JSX.Element => (
        <button
            type="button"
            role="radio"
            aria-checked={selected === id}
            aria-label={`${title}. ${about}`}
            title={about}
            key={id ?? "general"}
            className="mx_TelematWallpaperPicker_choice"
            onClick={() => pick(id)}
        >
            <span className="mx_TelematWallpaperPicker_preview">{preview}</span>
            <span className="mx_TelematWallpaperPicker_title">{title}</span>
        </button>
    );
    const ornament = ({ id, title, about }: Ornament): JSX.Element =>
        choice(
            id,
            title,
            about,
            <span
                className="mx_TelematWallpaperPicker_ornament"
                style={{ backgroundImage: `url("${ornamentUrl(id, isDark)}")`, opacity: OPACITY[strength] }}
            />,
        );
    const [today] = useState(() => holidayOrnament(new Date()));
    const now = ORNAMENTS.flatMap(({ ornaments }) => ornaments).find(
        ({ id }) => id === currentOrnament(wallpaper, new Date()),
    );
    const isHourly = wallpaper?.hourly !== false;
    const holiday = ORNAMENTS.flatMap(({ ornaments }) => ornaments).find(({ id }) => id === today);

    return (
        <div className="mx_TelematWallpaperPicker">
            {!roomIds && (
                <>
                    <div className="mx_TelematWallpaperPicker_row" role="group" aria-label="How much of it is seen">
                        {STRENGTHS.map(([value, label]) => (
                            <ChatFilter
                                key={value}
                                selected={strength === value}
                                aria-pressed={strength === value}
                                onClick={() => save(setWallpaper({ strength: value }))}
                            >
                                {label}
                            </ChatFilter>
                        ))}
                    </div>
                    <div className="mx_TelematWallpaperPicker_row">
                        <ChatFilter
                            selected={isHourly}
                            aria-pressed={isHourly}
                            onClick={() => save(setWallpaper({ hourly: !isHourly }))}
                        >
                            Change every hour
                        </ChatFilter>
                        <span className="mx_TelematWallpaperPicker_hint">
                            {isHourly && now ? `Now: ${now.title}` : "To the next one of the same group"}
                        </span>
                    </div>
                    <div className="mx_TelematWallpaperPicker_row">
                        <ChatFilter
                            selected={!!wallpaper?.holidays}
                            aria-pressed={!!wallpaper?.holidays}
                            onClick={() => save(setWallpaper({ holidays: !wallpaper?.holidays }))}
                        >
                            Change for holidays
                        </ChatFilter>
                        <span className="mx_TelematWallpaperPicker_hint">
                            {wallpaper?.holidays && holiday
                                ? `Today: ${holiday.title}`
                                : "For a few days around each one, then back to yours"}
                        </span>
                    </div>
                </>
            )}
            <div role="radiogroup" aria-label="Background">
                <div className="mx_TelematWallpaperPicker_grid">
                    {roomIds && choice(undefined, "As in all chats", "What's chosen in Settings → Appearance")}
                    {choice("none", "Plain", "No background")}
                </div>
                {ORNAMENTS.map(({ group, ornaments }) => (
                    <React.Fragment key={group}>
                        <h3 className="mx_TelematWallpaperPicker_group">{group}</h3>
                        <div className="mx_TelematWallpaperPicker_grid">{ornaments.map(ornament)}</div>
                    </React.Fragment>
                ))}
            </div>
        </div>
    );
}

/** Settings → Appearance: the ornament behind the messages of all chats. */
export function TelematWallpaperPanel(): JSX.Element {
    return (
        <SettingsSubsection
            heading="Chat background"
            description="Ornaments of many cultures, on all your devices. A chat can have its own: “Background…” in its menu or its info."
        >
            <Picker />
        </SettingsSubsection>
    );
}

function ChatWallpaperDialog({ chats, onFinished }: { chats: Room[]; onFinished: () => void }): JSX.Element {
    return (
        <BaseDialog
            className="mx_TelematWallpaperDialog"
            title={`Background of ${personName(chats)}`}
            onFinished={onFinished}
        >
            <p>{chats.length > 1 ? "For your chats with them." : "Only for this chat."} Nobody else sees it.</p>
            <Picker roomIds={chats.map((chat) => chat.roomId)} />
        </BaseDialog>
    );
}

/** Chooses the background of a chat, or of the chats with a person. */
export function showChatWallpaperPicker(chats: Room[]): void {
    Modal.createDialog(ChatWallpaperDialog, { chats });
}
