/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { logger } from "matrix-js-sdk/src/logger";

interface Props {
    children: ReactNode;
    /** What's there instead when it fails; nothing by default. */
    fallback?: ReactNode;
}

/** Around what the app works without, such as a background: if it fails it's left out, and the rest goes on. */
export class TelematOptional extends React.Component<Props, { hasFailed: boolean }> {
    public state = { hasFailed: false };

    public static getDerivedStateFromError(): { hasFailed: boolean } {
        return { hasFailed: true };
    }

    public componentDidCatch(error: Error): void {
        logger.error("Telemat: left out a part that failed", error);
    }

    public render(): ReactNode {
        return this.state.hasFailed ? this.props.fallback : this.props.children;
    }
}
