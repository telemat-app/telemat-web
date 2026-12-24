// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { EventEmitter } from "events";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "test-utils-rtl";

import { SDKContext } from "../../../../contexts/SDKContext.ts";
import { ScrollToTop } from "./ScrollToTop";

describe("ScrollToTop", () => {
    it("shows once the list is scrolled by more than a screen, and goes to its top", () => {
        const { container } = render(
            <SDKContext.Provider value={{ spaceStore: new EventEmitter() } as any}>
                <div data-virtuoso-scroller="true" />
                <ScrollToTop />
            </SDKContext.Provider>,
        );
        const list = container.querySelector<HTMLElement>("[data-virtuoso-scroller]")!;
        Object.defineProperty(list, "clientHeight", { value: 500 });
        list.scrollTo = ((options: ScrollToOptions) => {
            list.scrollTop = options.top!;
        }) as typeof list.scrollTo;

        list.scrollTop = 300;
        fireEvent.scroll(list);
        expect(screen.queryByRole("button")).toBeNull();

        list.scrollTop = 5000;
        fireEvent.scroll(list);
        fireEvent.click(screen.getByRole("button", { name: "Scroll to the top" }));
        expect(list.scrollTop).toBe(0);
        fireEvent.scroll(list);
        expect(screen.queryByRole("button")).toBeNull();
    });
});
