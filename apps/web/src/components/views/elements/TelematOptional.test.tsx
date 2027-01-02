/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React, { type JSX } from "react";
import { render } from "test-utils-rtl";
import { describe, expect, it, vi } from "vitest";

import { TelematOptional } from "./TelematOptional";

describe("TelematOptional", () => {
    it("leaves out what fails, and keeps what's around it", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const Failing = (): JSX.Element => {
            throw new Error("No ornament");
        };
        const { container } = render(
            <main>
                <TelematOptional>
                    <Failing />
                </TelematOptional>
                <TelematOptional fallback="plain">
                    <Failing />
                </TelematOptional>
                <TelematOptional> shown</TelematOptional>
            </main>,
        );
        expect(container).toHaveTextContent("plain shown");
    });
});
