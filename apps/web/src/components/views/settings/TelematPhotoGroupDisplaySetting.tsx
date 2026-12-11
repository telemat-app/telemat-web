/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEvent, type JSX, useState } from "react";

import Field from "../elements/Field";
import { getPhotoGroupDisplay, type PhotoGroupDisplay, setPhotoGroupDisplay } from "../../../telemat/albums";

/** How photos sent together are shown: every one, or collapsed to the first few. */
export function PhotoGroupDisplaySetting(): JSX.Element {
    const [display, setDisplay] = useState(getPhotoGroupDisplay());
    const onChange = (e: ChangeEvent<HTMLSelectElement>): void => {
        const value = e.target.value as PhotoGroupDisplay;
        setPhotoGroupDisplay(value);
        setDisplay(value);
    };
    return (
        <Field element="select" label="Show photos sent together as" value={display} onChange={onChange}>
            <option value="auto">Automatic: a gallery, or collapsed for WhatsApp groups over 10</option>
            <option value="gallery">A gallery of every photo</option>
            <option value="collapsed">Collapsed to the first four</option>
        </Field>
    );
}
