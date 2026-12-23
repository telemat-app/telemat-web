// @vitest-environment happy-dom
/*
Copyright 2026 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it } from "vitest";

import ToastStore from "../stores/ToastStore";
import { announceWhatsNew, NEWS, unseenNews } from "./whatsNew";

describe("whatsNew", () => {
    beforeEach(() => {
        localStorage.clear();
        ToastStore.sharedInstance().reset();
    });

    it("lists the newest entry first", () => {
        const dates = NEWS.map((n) => n.date);
        expect(dates).toEqual([...dates].sort().reverse());
    });

    it("only announces entries newer than the last seen", () => {
        const news = [
            { date: "2026-03-01", items: ["c"] },
            { date: "2026-02-01", items: ["b"] },
        ];
        expect(unseenNews("2026-02-01", news)).toEqual([news[0]]);
        expect(unseenNews("2026-03-01", news)).toEqual([]);
        expect(unseenNews(null, news)).toEqual([]);
    });

    it("says nothing on a new device", () => {
        announceWhatsNew();
        localStorage.setItem("mx_last_room_id", "!a:b");
        announceWhatsNew();
        expect(ToastStore.sharedInstance().getToasts()).toHaveLength(0);
    });

    it("announces to those who used it before", () => {
        localStorage.setItem("mx_last_room_id", "!a:b");
        announceWhatsNew();
        expect(ToastStore.sharedInstance().getToasts()).toHaveLength(1);
    });
});
