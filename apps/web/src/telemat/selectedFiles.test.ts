/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { MatrixEvent } from "matrix-js-sdk/src/matrix";
import { afterEach, describe, expect, it } from "vitest";

import { fitsShare, MAX_SELECTED_FILES, selectedFiles, uniqueNames } from "./selectedFiles";

const file = (id: string, ts = 0, msgtype = "m.image"): MatrixEvent =>
    new MatrixEvent({
        type: "m.room.message",
        event_id: id,
        room_id: "!room",
        origin_server_ts: ts,
        content: { msgtype, body: "photo.jpg", ...(msgtype === "m.text" ? {} : { url: "mxc://server/photo" }) },
    });

describe("selectedFiles", () => {
    afterEach(() => selectedFiles.end());

    it("chooses files and hands them over from the oldest", () => {
        selectedFiles.start([file("$2", 2)]);
        selectedFiles.toggle(file("$1", 1));
        selectedFiles.toggle(file("$3", 3));
        selectedFiles.toggle(file("$2", 2));
        expect(selectedFiles.roomId).toBe("!room");
        expect(selectedFiles.inOrder().map((event) => event.getId())).toEqual(["$1", "$3"]);
    });

    it("leaves out what isn't a file", () => {
        selectedFiles.start([file("$1")]);
        selectedFiles.add([file("$2", 0, "m.text")]);
        expect(selectedFiles.count).toBe(1);
    });

    it("has a limit", () => {
        selectedFiles.start([file("$first")]);
        selectedFiles.add(Array.from({ length: MAX_SELECTED_FILES + 5 }, (_, i) => file(`$${i}`)));
        expect(selectedFiles.count).toBe(MAX_SELECTED_FILES);
    });

    it("gives files with the same name names of their own", () => {
        expect(uniqueNames(["photo.jpg", "Photo.jpg", "photo (1).jpg", "a/b.txt", "", "LICENSE", "LICENSE"])).toEqual([
            "photo.jpg",
            "Photo (1).jpg",
            "photo (1) (1).jpg",
            "a_b.txt",
            "file",
            "LICENSE",
            "LICENSE (1)",
        ]);
    });

    it("shares no more at once than browsers allow", () => {
        const mb = (n: number): { size: number } => ({ size: n * 1024 * 1024 });
        expect(fitsShare([], mb(200))).toBe(true);
        expect(fitsShare([mb(30)], mb(20))).toBe(true);
        expect(fitsShare([mb(30)], mb(21))).toBe(false);
        expect(fitsShare(Array(10).fill(mb(1)), mb(1))).toBe(false);
    });
});
