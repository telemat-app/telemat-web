/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useRef, useState } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { useAccountData } from "../../../hooks/useAccountData";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import Modal from "../../../Modal";
import {
    addBirthdays,
    type Birthday,
    birthdayOf,
    comingBirthdays,
    daysIn,
    nextBirthday,
    setBirthday,
    telegramBirthdays,
} from "../../../telemat/birthdays";
import { setTelematSetting, type TelematSettings } from "../../../telemat/settings";
import { snackbar } from "../../../telemat/snackbar";
import { networkName } from "../../../telemat/origin";
import AccessibleButton from "../elements/AccessibleButton";
import DialogButtons from "../elements/DialogButtons";
import Field from "../elements/Field";
import StyledCheckbox from "../elements/StyledCheckbox";
import BaseDialog from "./BaseDialog";

const SHOWN = 5;

const monthName = (month: number): string => new Date(2024, month - 1).toLocaleDateString(undefined, { month: "long" });

/** "today", "tomorrow" or "17 May, in 12 days", with the age if the year is known. */
function describe(birthday: Birthday): string {
    const { date, inDays, age } = nextBirthday(birthday);
    const day = date.toLocaleDateString(undefined, { day: "numeric", month: "long" });
    const when = inDays === 0 ? "today" : inDays === 1 ? "tomorrow" : `${day}, in ${inDays} days`;
    return age ? `${when} · turns ${age}` : when;
}

/** Fills in the birthdays people show on Telegram, which takes a while the first time. */
function FromTelegram(): JSX.Element {
    const client = MatrixClientPeg.safeGet();
    const [text, setText] = useState<string>();
    const [isBusy, setBusy] = useState(false);
    const isGone = useRef(false);
    useEffect(() => {
        isGone.current = false;
        return () => void (isGone.current = true);
    }, []);

    const fill = async (): Promise<void> => {
        setBusy(true);
        let added = 0;
        try {
            for (;;) {
                const { birthdays, checked, total, done } = await telegramBirthdays(client);
                added += await addBirthdays(client, birthdays);
                if (done) break;
                setText(
                    `Asking Telegram: ${checked} of ${total || "…"} people. You can close this and come back later.`,
                );
                await new Promise((resolve) => setTimeout(resolve, 5000));
                if (isGone.current) return;
            }
            setText(added === 0 ? "No new ones on Telegram" : `Added ${added} from Telegram`);
        } catch (e) {
            logger.warn("Failed to get the birthdays from Telegram", e);
            setText("Telegram didn't give them. Try again later.");
        }
        setBusy(false);
    };
    return (
        <p>
            {!isBusy && (
                <AccessibleButton kind="link_inline" onClick={() => void fill()}>
                    Fill in those shown on Telegram
                </AccessibleButton>
            )}{" "}
            <span role="status">{text}</span>
        </p>
    );
}

interface Props {
    room: Room;
    onFinished: () => void;
}

/** Writes down when the person a chat is with was born, to be reminded of the day. */
export default function TelematBirthdayDialog({ room, onFinished }: Props): JSX.Element {
    // The context is given by the dialog itself, further in.
    const client = MatrixClientPeg.safeGet();
    const settings = useAccountData<TelematSettings>(client, "app.telemat.settings" as never);
    const [before] = useState(() => birthdayOf(room));
    const [today] = useState(() => new Date());
    const [month, setMonth] = useState(before?.month ?? today.getMonth() + 1);
    const [day, setDay] = useState(before?.day ?? 1);
    const [year, setYear] = useState(before?.year ? String(before.year) : "");
    const isYearValid = !year || (/^\d{4}$/.test(year) && +year >= 1900 && +year <= today.getFullYear());
    const others = comingBirthdays(client, settings).filter((other) => other.room !== room);

    const [hasTelegram] = useState(() => client.getVisibleRooms().some((chat) => networkName(chat) === "Telegram"));

    const save = (birthday: Birthday | undefined, done: string): void => {
        onFinished();
        void snackbar.run(setBirthday(room, birthday), done, () => setBirthday(room, before));
    };

    return (
        <BaseDialog className="mx_TelematBirthdayDialog" onFinished={onFinished} title={`Birthday of ${room.name}`}>
            <div className="mx_Dialog_content">
                <p>You're reminded in the morning of the day. Only you see it, on all your devices.</p>
                <div className="mx_TelematBirthdayDialog_date">
                    <Field
                        element="select"
                        label="Day"
                        value={String(Math.min(day, daysIn(month)))}
                        onChange={(ev: React.ChangeEvent<HTMLSelectElement>) => setDay(+ev.target.value)}
                    >
                        {Array.from({ length: daysIn(month) }, (_, i) => (
                            <option key={i} value={i + 1}>
                                {i + 1}
                            </option>
                        ))}
                    </Field>
                    <Field
                        element="select"
                        label="Month"
                        value={String(month)}
                        onChange={(ev: React.ChangeEvent<HTMLSelectElement>) => setMonth(+ev.target.value)}
                    >
                        {Array.from({ length: 12 }, (_, i) => (
                            <option key={i} value={i + 1}>
                                {monthName(i + 1)}
                            </option>
                        ))}
                    </Field>
                    <Field
                        label="Year, if you know it"
                        inputMode="numeric"
                        maxLength={4}
                        value={year}
                        forceValidity={isYearValid ? undefined : false}
                        onChange={(ev: React.ChangeEvent<HTMLInputElement>) => setYear(ev.target.value.trim())}
                    />
                </div>
                <StyledCheckbox
                    checked={!!settings.birthday_day_before}
                    onChange={(ev) => void setTelematSetting("birthday_day_before", ev.target.checked)}
                >
                    Remind me the day before too, for all birthdays
                </StyledCheckbox>
                {hasTelegram && <FromTelegram />}
                {others.length > 0 && (
                    <>
                        <h3>Coming up</h3>
                        <ul className="mx_TelematBirthdayDialog_others">
                            {others.slice(0, SHOWN).map((other) => (
                                <li key={other.room.roomId}>
                                    <span>{other.room.name}</span>
                                    <span>{describe(other.birthday)}</span>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
            <DialogButtons
                primaryButton="Save"
                primaryDisabled={!isYearValid}
                onPrimaryButtonClick={() =>
                    save(
                        { day: Math.min(day, daysIn(month)), month, year: year ? +year : undefined },
                        `You'll be reminded on ${Math.min(day, daysIn(month))} ${monthName(month)}`,
                    )
                }
                cancelButton={before ? "Remove" : "Cancel"}
                cancelButtonClass={before ? "danger" : undefined}
                onCancel={before ? () => save(undefined, "Birthday removed") : onFinished}
            />
        </BaseDialog>
    );
}

export function showBirthday(room: Room): void {
    Modal.createDialog(TelematBirthdayDialog, { room });
}
