/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
import { describe, expect, it } from "vitest";

import { linkedThing, linkedThings } from "./linkedThings";

const embedOf = (link: string): string | undefined => linkedThing(link)?.embed;

// The same cases are in Telemat for Android's LinkedThingsTest.kt.
describe("linkedThing", () => {
    it("knows folders and files of Google Drive, whichever account they were opened with", () => {
        expect(linkedThing("https://drive.google.com/drive/folders/1AbC_def-123?usp=sharing")?.title).toBe(
            "Folder on Google Drive",
        );
        expect(embedOf("https://drive.google.com/drive/u/1/folders/1AbC_def-123")).toBe(
            "https://drive.google.com/embeddedfolderview?id=1AbC_def-123#list",
        );
        expect(embedOf("https://drive.google.com/file/d/1AbC_def-123/view?usp=drive_link")).toBe(
            "https://drive.google.com/file/d/1AbC_def-123/preview",
        );
        expect(embedOf("https://drive.google.com/open?id=1AbC_def-123")).toBe(
            "https://drive.google.com/file/d/1AbC_def-123/preview",
        );
        expect(linkedThing("https://drive.google.com/drive/my-drive")).toBeUndefined();
    });

    it("knows Google's documents", () => {
        expect(embedOf("https://docs.google.com/spreadsheets/d/1AbC_def-123/edit#gid=0")).toBe(
            "https://docs.google.com/spreadsheets/d/1AbC_def-123/preview",
        );
        expect(linkedThing("https://docs.google.com/document/u/0/d/1AbC_def-123/edit")?.title).toBe(
            "Document on Google Docs",
        );
        expect(embedOf("https://docs.google.com/forms/d/e/1AbC_def-123/viewform")).toContain("viewform?embedded=true");
    });

    it("knows videos and music", () => {
        expect(embedOf("https://youtu.be/aqz-KE-bpKQ?t=42s")).toBe(
            "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?start=42",
        );
        expect(embedOf("https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=x")).toBe(
            "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
        );
        expect(linkedThing("https://m.youtube.com/shorts/aqz-KE-bpKQ")?.title).toBe("Short on YouTube");
        expect(linkedThing("https://www.youtube.com/@someone")).toBeUndefined();
        expect(embedOf("https://vimeo.com/76979871")).toBe("https://player.vimeo.com/video/76979871");
        expect(linkedThing("https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=1")?.title).toBe(
            "Song on Spotify",
        );
    });

    it("knows issues, pull requests and repositories", () => {
        expect(linkedThing("https://github.com/matrix-org/synapse/issues/12#issuecomment-1")?.title).toBe(
            "Issue #12 in matrix-org/synapse",
        );
        expect(linkedThing("https://github.com/matrix-org/synapse/pull/34/files")?.github).toBe(
            "repos/matrix-org/synapse/issues/34",
        );
        expect(linkedThing("https://github.com/matrix-org/synapse")?.title).toBe("matrix-org/synapse on GitHub");
        expect(linkedThing("https://github.com/matrix-org/synapse/blob/main/README.md")).toBeUndefined();
    });

    it("leaves other links alone, also those that only look alike", () => {
        expect(linkedThing("https://example.org/drive.google.com/file/d/1AbC_def-123")).toBeUndefined();
        expect(linkedThing("https://drive.google.com.example.org/file/d/1AbC_def-123/view")).toBeUndefined();
        expect(linkedThing("http://youtu.be/aqz-KE-bpKQ")).toBeUndefined();
        expect(linkedThing("https://youtu.be/<script>")).toBeUndefined();
    });
});

describe("linkedThings", () => {
    it("takes each once, without what follows the link", () => {
        const things = linkedThings(
            "Look (https://youtu.be/aqz-KE-bpKQ), and https://youtu.be/aqz-KE-bpKQ. Also https://vimeo.com/76979871!",
        );
        expect(things.map((thing) => thing.service)).toEqual(["youtube", "vimeo"]);
    });

    it("doesn't make cards of a long list", () => {
        expect(linkedThings([1, 2, 3, 4].map((n) => `https://vimeo.com/${n}`).join("\n"))).toEqual([]);
    });
});
