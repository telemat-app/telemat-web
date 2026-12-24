// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { act, render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { installWay, watchInstall } from "../../telemat/install";
import { TelematInstallBar, TelematInstallButton } from "./TelematInstall";

vi.mock("../../telemat/phone", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../telemat/phone")>()),
    useIsPhone: () => true,
}));

function offerInstall(): ReturnType<typeof vi.fn> {
    const prompt = vi.fn().mockResolvedValue({ outcome: "dismissed" });
    act(() => void window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt })));
    return prompt;
}

describe("installing Telemat", () => {
    beforeAll(() => watchInstall());
    afterEach(() => {
        act(() => void window.dispatchEvent(new Event("appinstalled")));
        localStorage.clear();
        vi.restoreAllMocks();
    });

    it("is offered once the browser can, and asks it once", async () => {
        const { container } = render(<TelematInstallButton />);
        expect(container.innerHTML).toBe("");

        const prompt = offerInstall();
        await userEvent.click(screen.getByRole("button", { name: "Add to home screen" }));
        expect(prompt).toHaveBeenCalledOnce();
        expect(container.innerHTML).toBe("");
    });

    it("isn't offered any more once it's installed", () => {
        const { container } = render(<TelematInstallBar />);
        offerInstall();
        expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
        act(() => void window.dispatchEvent(new Event("appinstalled")));
        expect(container.innerHTML).toBe("");
    });

    it("leaves the bar closed, but not the other ways to it", async () => {
        const { container } = render(<TelematInstallBar />);
        offerInstall();
        await userEvent.click(screen.getByRole("button", { name: "Don't show again" }));
        expect(container.innerHTML).toBe("");
        expect(installWay()).toBe("ask");
    });

    it("goes by the steps on iPhones, whose browsers can't be asked", async () => {
        vi.resetModules();
        const fresh = await import("../../telemat/install");
        expect(fresh.installWay()).toBeNull();
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)");
        expect(fresh.installWay()).toBe("ios");
    });
});
