/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import type { News } from "../../../telemat/whatsNew";
import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";

interface Props {
    news: News[];
    onFinished: () => void;
}

export default function TelematWhatsNewDialog({ news, onFinished }: Props): JSX.Element {
    return (
        <BaseDialog className="mx_TelematWhatsNewDialog" onFinished={onFinished} title="What's new in Telemat">
            <div className="mx_Dialog_content">
                {news.map(({ date, items }) => (
                    <section key={date}>
                        <h3>
                            {new Date(date + "T12:00").toLocaleDateString(undefined, { day: "numeric", month: "long" })}
                        </h3>
                        <ul>
                            {items.map((item) => (
                                <li key={item}>{item}</li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            <DialogButtons primaryButton="OK" onPrimaryButtonClick={onFinished} hasCancel={false} />
        </BaseDialog>
    );
}
