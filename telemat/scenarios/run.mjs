#!/usr/bin/env node
/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// The browser scenarios: node telemat/scenarios/run.mjs [names…] [--phone|--desk]
//
// Goes through the app like a person would, with chats as the bridges make them, on a homeserver of its own in Docker
// (started here, on 127.0.0.1:8611). Screenshots of every step come into telemat/scenarios/out. Build the app first:
// `pnpm build` in apps/web. BROWSER=firefox for Firefox, in big-account only.

import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEBAPP = path.resolve(HERE, "../../apps/web/webapp");
const HS_DATA = path.join(HERE, "out/homeserver");
const HS_NAME = "tabtest-hs";
const IMAGE = "matrixdotorg/synapse:latest";

const args = process.argv.slice(2);
const all = readdirSync(HERE)
    .filter((file) => file.endsWith(".cjs") && file !== "lib.cjs")
    .map((file) => file.replace(".cjs", ""));
const names = args.filter((arg) => !arg.startsWith("--"));
const modes = ["desk", "phone"].filter(
    (mode) => !args.some((arg) => arg.startsWith("--")) || args.includes(`--${mode}`),
);

const docker = (...command) => execFileSync("docker", command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

async function startHomeserver() {
    const isThere = docker("ps", "-a", "--format", "{{.Names}}").split("\n").includes(HS_NAME);
    if (isThere) docker("start", HS_NAME);
    else {
        mkdirSync(HS_DATA, { recursive: true });
        const user = `${process.getuid()}:${process.getgid()}`;
        const volume = `${HS_DATA}:/data`;
        const env = ["-e", "SYNAPSE_SERVER_NAME=tabtest.local", "-e", "SYNAPSE_REPORT_STATS=no"];
        docker("run", "--rm", "--user", user, "-v", volume, ...env, IMAGE, "generate");
        const quick = "{per_second: 100, burst_count: 1000}";
        const more = `
enable_registration_without_verification: true
login_via_existing_session: {enabled: true, require_ui_auth: false, token_timeout: 5m}
max_event_delay_duration: 366d
rc_message: ${quick}
rc_registration: ${quick}
rc_login: {address: ${quick}, account: ${quick}}
`;
        writeFileSync(path.join(HS_DATA, "homeserver.yaml"), more, { flag: "a" });
        docker("run", "-d", "--name", HS_NAME, "--user", user, "-v", volume, "-p", "127.0.0.1:8611:8008", IMAGE);
    }
    for (let i = 0; i < 60; i++) {
        if ((await fetch("http://127.0.0.1:8611/_matrix/client/versions").catch(() => null))?.ok) return;
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("The test homeserver doesn't start");
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
Object.assign(TYPES, {
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
});

/** The built app, for the test homeserver. */
function serveApp() {
    const config = {
        default_server_config: { "m.homeserver": { base_url: "http://127.0.0.1:8611", server_name: "tabtest.local" } },
        brand: "Telemat",
        custom_translations_url: "telemat-naming.json",
    };
    return new Promise((resolve, reject) => {
        const server = http.createServer((request, response) => {
            const { pathname } = new URL(request.url, "http://x");
            if (/^\/config(\.[\w.]+)?\.json$/.test(pathname)) {
                response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(config));
                return;
            }
            const file = path.join(WEBAPP, pathname === "/" ? "index.html" : path.normalize(pathname));
            if (!file.startsWith(WEBAPP) || !existsSync(file) || !statSync(file).isFile()) {
                response.writeHead(404).end();
                return;
            }
            response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
            createReadStream(file).pipe(response);
        });
        // One that's there already serves the same app.
        server.on("error", (error) => (error.code === "EADDRINUSE" ? resolve(undefined) : reject(error)));
        server.listen(8077, "127.0.0.1", () => resolve(server));
    });
}

if (!existsSync(path.join(WEBAPP, "index.html"))) throw new Error("Build the app first: pnpm build in apps/web");
mkdirSync(path.join(HERE, "out"), { recursive: true });
await startHomeserver();
const server = await serveApp();
const require = createRequire(path.resolve(HERE, "../../apps/web/package.json"));
const PW = path.dirname(createRequire(require.resolve("@playwright/test")).resolve("playwright-core/package.json"));
let failures = 0;
for (const name of names.length ? names : all) {
    for (const MODE of modes) {
        const env = { ...process.env, PW, MODE, OUT: path.join(HERE, "out") };
        // Not spawnSync, which would hold up the app's server.
        const child = spawn("node", [path.join(HERE, `${name}.cjs`)], { env, stdio: ["ignore", "pipe", "inherit"] });
        let output = "";
        child.stdout.on("data", (data) => (output += data));
        await new Promise((resolve) => child.on("close", resolve));
        const problems = output.split("\n").filter((line) => /^(FAILED|PE|API)/.test(line));
        if (child.exitCode !== 0 || problems.length) failures++;
        console.log(`${child.exitCode === 0 && !problems.length ? "✓" : "✗"} ${name} (${MODE})`);
        for (const line of problems) console.log(`    ${line.slice(0, 200)}`);
        if (process.env.VERBOSE) console.log(output);
    }
}
server?.close();
process.exit(failures ? 1 : 0);
