/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ShareIosIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import BaseDialog from "./BaseDialog";
import DialogButtons from "../elements/DialogButtons";

interface Props {
    way: "ios" | "firefox";
    onFinished: () => void;
}

/** How to add Telemat to the home screen in the browsers which don't let a page ask for it. */
export default function TelematInstallDialog({ way, onFinished }: Props): JSX.Element {
    return (
        <BaseDialog className="mx_TelematInstallDialog" onFinished={onFinished} title="Add Telemat to the home screen">
            <div className="mx_Dialog_content">
                {way === "ios" ? (
                    <ol>
                        <li>
                            Tap Share <ShareIosIcon aria-hidden /> in the browser's bar. If it isn't there, tap •••
                            first.
                        </li>
                        <li>Scroll down and tap “Add to Home Screen”.</li>
                        <li>Tap “Add”, then open Telemat from its icon. It may ask you to sign in once more.</li>
                    </ol>
                ) : (
                    <ol>
                        <li>Tap ⋮ in the browser's bar.</li>
                        <li>Tap “Add to Home screen” or “Install”.</li>
                        <li>Confirm, then open Telemat from its icon.</li>
                    </ol>
                )}
            </div>
            <DialogButtons primaryButton="OK" onPrimaryButtonClick={onFinished} hasCancel={false} />
        </BaseDialog>
    );
}
