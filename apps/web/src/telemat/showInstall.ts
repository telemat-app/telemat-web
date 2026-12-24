/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import Modal from "../Modal";
import TelematInstallDialog from "../components/views/dialogs/TelematInstallDialog";
import { askToInstall, installWay } from "./install";

/** Installs Telemat as an app: the browser's question, or the steps where it has none. */
export function install(): void {
    const way = installWay();
    if (way === "ask") void askToInstall();
    else if (way) Modal.createDialog(TelematInstallDialog, { way });
}
