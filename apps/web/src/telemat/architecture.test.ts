/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** How Telemat's own modules may depend on each other, so that changing one can't break another from afar. */
describe("the modules of src/telemat", () => {
    const modules = new Map(
        readdirSync(__dirname)
            .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
            .map((file) => {
                const text = readFileSync(path.join(__dirname, file), "utf8");
                // A type is gone once it's built.
                const imports = [...text.matchAll(/^import (?!type )[^;]*?from "\.\/(\w+)(?:\.tsx?)?"/gm)];
                return [file.replace(/\.tsx?$/, ""), new Set(imports.map(([, name]) => name))];
            }),
    );

    it("don't depend on each other in circles", () => {
        const circles = new Set<string>();
        const follow = (name: string, before: string[]): void => {
            const at = before.indexOf(name);
            if (at >= 0) {
                circles.add(before.slice(at).sort().join(" ↔ "));
                return;
            }
            if (before.length < 10) modules.get(name)?.forEach((next) => follow(next, [...before, name]));
        };
        for (const name of modules.keys()) follow(name, []);
        expect([...circles]).toEqual([]);
    });
});
