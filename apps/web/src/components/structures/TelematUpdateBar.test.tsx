// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { act, render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import PlatformPeg from "../../PlatformPeg";
import { hideAppUpdate, showAppUpdate } from "../../telemat/appUpdate";
import { TelematUpdateBar } from "./TelematUpdateBar";

describe("TelematUpdateBar", () => {
    afterEach(() => {
        act(() => hideAppUpdate());
        vi.restoreAllMocks();
    });

    it("offers a new version, and says that it's being loaded", async () => {
        const installUpdate = vi.fn();
        vi.spyOn(PlatformPeg, "get").mockReturnValue({ installUpdate } as any);
        const { container } = render(<TelematUpdateBar />);
        expect(container.innerHTML).toBe("");

        act(() => showAppUpdate());
        await userEvent.click(screen.getByRole("button", { name: "Update" }));
        expect(installUpdate).toHaveBeenCalledOnce();
        expect(screen.getByText("Updating Telemat…")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
    });
});
