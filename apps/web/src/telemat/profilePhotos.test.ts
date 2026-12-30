/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it } from "vitest";

import { withCurrentFirst } from "./profilePhotos";

describe("withCurrentFirst", () => {
    it("puts the present picture first, once", () => {
        const photos = [
            { mxc: "mxc://a/3", date: 3 },
            { mxc: "mxc://a/2", date: 2, current: true },
            { mxc: "mxc://a/1", date: 1 },
        ];
        // The bridge can have copied the same picture to another address.
        expect(withCurrentFirst(photos, "mxc://a/avatar")).toEqual([
            { mxc: "mxc://a/avatar", date: 2, current: true },
            { mxc: "mxc://a/3", date: 3 },
            { mxc: "mxc://a/1", date: 1 },
        ]);
    });

    it("shows it when it isn't listed", () => {
        expect(withCurrentFirst([], "mxc://a/1")).toEqual([{ mxc: "mxc://a/1", date: undefined, current: true }]);
    });
});
