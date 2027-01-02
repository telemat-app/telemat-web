#!/usr/bin/env node
/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// Checks all of Telemat for the web in one go: node telemat/check.mjs [--fast] [--accept]
//
//   types       the whole app compiles
//   format      the code is formatted
//   unit tests  all of them, Element's too. Those which expect what Telemat does differently on purpose are listed in
//               known-failures.json; any other failure is news. --fast runs only those of Telemat's modules and of the
//               parts it changes most, --accept writes the list anew.
//
// telemat/scenarios has the browser scenarios, which need the test homeserver: see telemat/README.md.

import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KNOWN = path.join(ROOT, "telemat/known-failures.json");
const isFast = process.argv.includes("--fast");
const isAccepting = process.argv.includes("--accept");
const FAST = ["src/telemat", "src/stores", "src/viewmodels/room-list", "src/components/views/dialogs"];

const run = (args, cwd = ROOT) =>
    spawnSync("corepack", ["pnpm", "exec", ...args], {
        cwd,
        encoding: "utf8",
        maxBuffer: 1 << 28,
        env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
    });

let isGood = true;
function report(name, problems) {
    console.log(`${problems.length ? "✗" : "✓"} ${name}`);
    for (const line of problems.slice(0, 40)) console.log(`    ${line}`);
    if (problems.length > 40) console.log(`    … and ${problems.length - 40} more`);
    isGood &&= problems.length === 0;
}

const types = run(["tsc", "--noEmit"], path.join(ROOT, "apps/web"));
report("types", types.status === 0 ? [] : types.stdout.split("\n").filter((line) => line.includes("error TS")));

const format = run(["oxfmt", "--check", "apps/web/src", "telemat"]);
report("format", format.status === 0 ? [] : format.stdout.split("\n").filter((line) => /^\S+\.\w+/.test(line)));

const out = path.join(os.tmpdir(), `telemat-check-${process.pid}.json`);
const folders = isFast ? FAST.map((folder) => `apps/web/${folder}`) : ["apps/web/src"];
// eslint-disable-next-line prettier/prettier
run([
    "vitest",
    "run",
    "--project",
    "element-web (unit)",
    "--reporter=json",
    `--outputFile=${out}`,
    "--maxWorkers=10",
    ...folders,
]);
const results = JSON.parse(readFileSync(out, "utf8"));
rmSync(out);

const failed = new Map();
const passed = new Set();
for (const file of results.testResults) {
    const name = path.relative(path.join(ROOT, "apps/web/src"), file.name);
    const isFileBroken = file.status === "failed" && !file.assertionResults.some((test) => test.status === "failed");
    if (isFileBroken) failed.set(name, file.message.split("\n")[0]);
    for (const test of file.assertionResults) {
        const id = `${name} > ${test.fullName}`;
        if (test.status === "failed") failed.set(id, test.failureMessages[0]?.split("\n")[0].slice(0, 160));
        else passed.add(id);
    }
}
if (isAccepting) {
    writeFileSync(KNOWN, JSON.stringify([...failed.keys()].sort(), null, 4) + "\n");
    console.log(`${failed.size} known failures -> ${path.relative(ROOT, KNOWN)}`);
}
const known = new Set(JSON.parse(readFileSync(KNOWN, "utf8")));
report(
    `unit tests: ${results.numPassedTests} passed, ${failed.size} known to differ`,
    [...failed].filter(([id]) => !known.has(id)).map(([id, message]) => `${id}\n        ${message}`),
);
const fixed = [...known].filter((id) => passed.has(id));
if (fixed.length) console.log(`  ${fixed.length} known failures pass now: run with --accept to take them off the list`);

process.exit(isGood ? 0 : 1);
