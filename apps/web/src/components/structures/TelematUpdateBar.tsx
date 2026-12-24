/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import { Button, InlineSpinner } from "@vector-im/compound-web";

import PlatformPeg from "../../PlatformPeg";
import { useAppUpdate } from "../../telemat/appUpdate";

/** Above the chat list when there's a new version of the app: one tap loads it. */
export function TelematUpdateBar(): JSX.Element | null {
    const isAvailable = useAppUpdate();
    const [isUpdating, setIsUpdating] = useState(false);
    if (!isAvailable) return null;

    const update = (): void => {
        setIsUpdating(true);
        PlatformPeg.get()?.installUpdate();
    };
    return (
        <div className="mx_TelematUpdateBar" role="status">
            <span>{isUpdating ? "Updating Telemat…" : "A new version of Telemat is ready"}</span>
            {isUpdating ? (
                <InlineSpinner />
            ) : (
                <Button size="md" onClick={update}>
                    Update
                </Button>
            )}
        </div>
    );
}
