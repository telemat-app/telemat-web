// How much work an account of 1,600 rooms is for the web app: idle, and while a bridge brings in old chats.
// A made-up /sync, so it's quick. FLOOD=0 for no new events. Writes flood.cpuprofile.
const PWm = require(process.env.PW);
const FF = process.env.BROWSER === "firefox";
const chromium = FF ? PWm.firefox : PWm.chromium;
const cp = require("child_process"),
    fs = require("fs");
const HS = "http://127.0.0.1:8611",
    U = process.env.URL || "http://127.0.0.1:8077/",
    P = "verapass123";
const N = +(process.env.ROOMS || 1600),
    FLOOD = process.env.FLOOD !== "0",
    SECS = +(process.env.SECS || 15),
    phone = process.env.MODE === "phone";
const NET = ["telegram", "whatsapp", "instagram", "messenger"],
    NAMES = ["Anna", "Bob", "Carl", "Dora", "Emil", "Софія", "Hana", "Ivan", "Jana", "Karel"];
(async () => {
    const user = "flood" + Date.now();
    cp.execFileSync("docker", [
        "exec",
        "tabtest-hs",
        "register_new_matrix_user",
        "-u",
        user,
        "-p",
        P,
        "--no-admin",
        "-c",
        "/data/homeserver.yaml",
        "http://localhost:8008",
    ]);
    const me = `@${user}:tabtest.local`;
    let n = 0;
    const now = Date.now();
    const ev = (type, sender, content, ts, state_key) => ({
        type,
        sender,
        content,
        event_id: "$e" + n++ + user,
        origin_server_ts: ts,
        ...(state_key === undefined ? {} : { state_key }),
    });
    const mkRoom = (i, msgs) => {
        const net = NET[i % 4],
            dm = i % 3 !== 0,
            bot = `@${net}bot:tabtest.local`,
            ts = now - i * 3600e3,
            who = Array.from({ length: dm ? 1 : 12 }, (_, k) => `@${net}_${i * 100 + k}:tabtest.local`);
        const state = [
            ev("m.room.create", bot, { room_version: "10", creator: bot }, ts, ""),
            ev("m.room.power_levels", bot, { users: { [bot]: 100 } }, ts, ""),
            ev("m.room.name", bot, { name: dm ? `${NAMES[i % 10]} ${i % 400}` : `Group ${i}` }, ts, ""),
            ev(
                "m.room.topic",
                bot,
                {
                    topic: dm
                        ? `${net[0].toUpperCase() + net.slice(1)} private chat · +49151${100000 + (i % 900)}`
                        : "",
                },
                ts,
                "",
            ),
            ev("m.room.join_rules", bot, { join_rule: "invite" }, ts, ""),
            ev(
                "m.bridge",
                bot,
                { bridgebot: bot, protocol: { id: net, displayname: net }, channel: { id: "" + i } },
                ts,
                "x",
            ),
            ev("m.room.member", bot, { membership: "join", displayname: net + " bridge bot" }, ts, bot),
            ev("m.room.member", me, { membership: "join", displayname: "Me" }, ts, me),
            ...who.map((w, k) =>
                ev("m.room.member", w, { membership: "join", displayname: `${NAMES[(i + k) % 10]} ${i % 400}` }, ts, w),
            ),
        ];
        return {
            state: { events: state },
            timeline: {
                events: Array.from({ length: msgs }, (_, k) =>
                    ev(
                        "m.room.message",
                        who[k % who.length],
                        { msgtype: "m.text", body: `Message ${k} in ${i}, with some words to it` },
                        ts + k * 1000,
                    ),
                ),
                limited: false,
                prev_batch: "p",
            },
            ephemeral: { events: [] },
            account_data: { events: [] },
            unread_notifications: { notification_count: 0, highlight_count: 0 },
            summary: { "m.joined_member_count": who.length + 2 },
        };
    };
    const b = await chromium.launch(FF ? {} : { executablePath: "/usr/bin/google-chrome", args: ["--headless=new"] });
    const c = await b.newContext(
        phone
            ? FF
                ? { viewport: { width: 390, height: 760 }, hasTouch: true, deviceScaleFactor: 2.6 }
                : { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true }
            : { viewport: { width: 1280, height: 800 } },
    );
    for (const g of ["local-network-access", "loopback-network", "notifications"])
        await c.grantPermissions([g]).catch(() => {});
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log("PE", e.message.slice(0, 200)));
    const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
    };
    const echo = [];
    const direct = {};
    const rules = [];
    const sid = (k) => `!space${k}${user}:tabtest.local`;
    const addDm = (i) => {
        if (i % 3) (direct[`@${NET[i % 4]}_${i * 100}:tabtest.local`] ??= []).push(`!r${i}${user}:tabtest.local`);
    };
    const child = (i, ts) =>
        ev(
            "m.space.child",
            `@${NET[i % 4]}bot:tabtest.local`,
            { via: ["tabtest.local"] },
            ts,
            `!r${i}${user}:tabtest.local`,
        );
    const space = (k) => {
        const bot = `@${NET[k]}bot:tabtest.local`;
        const st = [
            ev("m.room.create", bot, { room_version: "10", creator: bot, type: "m.space" }, 1, ""),
            ev("m.room.name", bot, { name: NET[k] + " (Me)" }, 1, ""),
            ev("m.room.topic", bot, { topic: `Your ${NET[k]} bridged chats - me` }, 1, ""),
            ev("m.room.member", me, { membership: "join" }, 1, me),
            ev("m.room.member", bot, { membership: "join" }, 1, bot),
        ];
        for (let i = k; i < N; i += 4) st.push(child(i, 1));
        return {
            state: { events: st },
            timeline: { events: [], limited: false, prev_batch: "p" },
            ephemeral: { events: [] },
            account_data: { events: [] },
            unread_notifications: {},
            summary: {},
        };
    };
    const push = () => ({
        type: "m.push_rules",
        content: {
            global: {
                override: [{ rule_id: ".m.rule.master", default: true, enabled: false, conditions: [], actions: [] }],
                room: rules.map((x) => ({ rule_id: x, default: false, enabled: true, actions: [] })),
                sender: [],
                content: [],
                underride: [
                    {
                        rule_id: ".m.rule.message",
                        default: true,
                        enabled: true,
                        conditions: [{ kind: "event_match", key: "type", pattern: "m.room.message" }],
                        actions: ["notify"],
                    },
                ],
            },
        },
    });
    let t = 0,
        next = N,
        flooding = false;
    const reqs = {},
        puts = {};
    await p.route(HS + "/**", async (r) => {
        const u = new URL(r.request().url());
        const k = r.request().method() + " " + u.pathname.replace(/![^/]+|%21[^/]+/g, "!").slice(0, 70);
        reqs[k] = (reqs[k] || 0) + 1;
        if (r.request().method() === "PUT") {
            const q = u.pathname.split("/").pop();
            puts[q] = (puts[q] || 0) + 1;
        }
        if (u.pathname.includes("/rooms/") && r.request().method() === "GET")
            return r.fulfill({
                status: 200,
                headers: cors,
                contentType: "application/json",
                body: JSON.stringify({ chunk: [], start: "a", members: [], joined: {} }),
            });
        const am = /\/user\/[^/]+\/account_data\/([^/]+)$/.exec(u.pathname);
        if (am && r.request().method() === "PUT") {
            echo.push({ type: decodeURIComponent(am[1]), content: JSON.parse(r.request().postData()) });
            return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "{}" });
        }
        if (!/\/v3\/sync$/.test(u.pathname) || r.request().method() === "OPTIONS") return r.continue();
        if (r.request().method() === "OPTIONS") return r.continue();
        const base = {
            device_one_time_keys_count: { signed_curve25519: 50 },
            account_data: { events: [] },
            rooms: { join: {} },
        };
        if (!u.searchParams.get("since") || (u.searchParams.get("since") === "s0" && t === 0)) {
            for (let i = 0; i < N; i++) base.rooms.join[`!r${i}${user}:tabtest.local`] = mkRoom(i, 2);
            for (let i = 0; i < N; i++) {
                addDm(i);
                if (i % 5 === 0) rules.push(`!r${i}${user}:tabtest.local`);
            }
            for (let k = 0; k < 4; k++) base.rooms.join[sid(k)] = space(k);
            base.account_data.events.push({ type: "m.direct", content: direct }, push());
            t = 1;
        } else {
            await new Promise((f) => setTimeout(f, +(process.env.GAP || 1000)));
            if (flooding) {
                {
                    base.rooms.join[`!r${next}${user}:tabtest.local`] = mkRoom(next, 20);
                    addDm(next);
                    base.account_data.events.push({ type: "m.direct", content: direct });
                    rules.push(`!r${next}${user}:tabtest.local`);
                    base.account_data.events.push(push());
                    base.rooms.join[sid(next % 4)] = {
                        state: { events: [] },
                        timeline: { events: [child(next, Date.now())], limited: false, prev_batch: "p" },
                        ephemeral: { events: [] },
                        account_data: { events: [] },
                        unread_notifications: {},
                        summary: {},
                    };
                    next++;
                }
                for (let i = 0; i < 4; i++) {
                    const q = (n * 7 + i) % N;
                    const m = mkRoom(q, 3);
                    m.state.events = [];
                    base.rooms.join[`!r${q}${user}:tabtest.local`] = m;
                }
            }
        }
        base.account_data.events.push(...echo.splice(0));
        base.next_batch = "s" + ++t;
        return r
            .fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(base) })
            .catch(() => {});
    });
    await p.goto(U + "#/login");
    await p.waitForSelector("#mx_LoginForm_username", { timeout: 60000 });
    await p.fill("#mx_LoginForm_username", user);
    await p.fill("#mx_LoginForm_password", P);
    const t0 = Date.now();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.mxMatrixClientPeg?.get()?.getRooms().length > 1000, null, { timeout: 120000 });
    await p.waitForSelector(".mx_RoomListPanel [role=option]", { timeout: 60000 });
    console.log("list after", Date.now() - t0, "ms");
    await p.waitForTimeout(8000);
    const skip = p.getByRole("button", { name: /not now|skip|later|dismiss/i });
    for (let k = 0; k < 3 && (await skip.count()); k++) {
        await skip
            .first()
            .click({ timeout: 2000 })
            .catch(() => {});
        await p.waitForTimeout(500);
    }
    await p
        .locator(".mx_RoomListPanel [role=option]")
        .nth(1)
        .click()
        .catch(() => {});
    await p.waitForTimeout(3000);
    if (phone) {
        await p.evaluate(() => history.back());
        await p.waitForTimeout(500);
        await p.waitForTimeout(800);
    }
    const s = FF
        ? {
              send: async (x) =>
                  x === "Profiler.stop"
                      ? { profile: {} }
                      : x === "Performance.getMetrics"
                        ? { metrics: [] }
                        : undefined,
          }
        : await c.newCDPSession(p);
    await s.send("Profiler.enable");
    await s.send("Profiler.setSamplingInterval", { interval: 500 });
    await s.send("Performance.enable");
    if (process.env.SLOW) await s.send("Emulation.setCPUThrottlingRate", { rate: +process.env.SLOW });
    const m = async () =>
        Object.fromEntries((await s.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    await p.evaluate(() => {
        window.__gaps = [];
        let l = performance.now();
        const k = (t) => {
            if (t - l > 60) __gaps.push(Math.round(t - l));
            l = t;
            requestAnimationFrame(k);
        };
        requestAnimationFrame(k);
    });
    await p.evaluate(() => {
        window.__long = [];
        try {
            new PerformanceObserver((l) => l.getEntries().forEach((e) => __long.push(Math.round(e.duration)))).observe({
                entryTypes: ["longtask"],
            });
        } catch {}
    });
    for (const mode of FLOOD ? ["idle", "flood"] : ["idle"]) {
        flooding = mode === "flood";
        Object.keys(reqs).forEach((k) => delete reqs[k]);
        await p.evaluate(() => {
            __long.length = 0;
            __gaps.length = 0;
        });
        const a = await m();
        await s.send("Profiler.start");
        const box = await p.locator(".mx_RoomListPanel").boundingBox();
        await p.mouse.move(box.x + 150, box.y + 400);
        for (let i = 0; i < SECS; i++) {
            if (process.env.SCROLL === "1") await p.mouse.wheel(0, i % 2 ? 400 : -400);
            await p.waitForTimeout(1000);
        }
        const { profile } = await s.send("Profiler.stop");
        const z = await m();
        fs.writeFileSync(
            `${process.env.OUT || __dirname + "/out"}/big-account-${mode}.cpuprofile`,
            JSON.stringify(profile),
        );
        const L = await p.evaluate(() => __long);
        const G = await p.evaluate(() => __gaps);
        console.log(
            mode,
            "frames over 60 ms:",
            G.length,
            "longest",
            Math.max(0, ...G),
            "ms, in all",
            G.reduce((a, b) => a + b, 0),
            "ms of",
            SECS * 1000,
        );
        const tap = async () => {
            const r = [];
            for (let i = 0; i < 4; i++) {
                const row = p.locator(".mx_RoomListPanel [role=option]").nth(1 + i);
                const before = await p
                    .locator(".mx_RoomHeader_heading")
                    .innerText({ timeout: 200 })
                    .catch(() => "");
                const x = Date.now();
                await row.click({ timeout: 8000 }).catch(() => {});
                await p
                    .waitForFunction(
                        (b) => {
                            const h = document.querySelector(".mx_RoomHeader_heading");
                            return h && h.innerText !== b && document.querySelector(".mx_EventTile");
                        },
                        before,
                        { timeout: 8000, polling: "raf" },
                    )
                    .catch(() => {});
                r.push(Date.now() - x);
                if (phone) await p.evaluate(() => history.back());
                await p.waitForTimeout(500);
                await p.waitForTimeout(600);
            }
            return r;
        };
        console.log(" opening a chat, ms:", (await tap()).join(" "));
        const d = (k) => Math.round(((z[k] - a[k]) * 1000) / SECS);
        console.log(
            mode,
            "ms per second: script",
            d("ScriptDuration"),
            "layout",
            d("LayoutDuration"),
            "style",
            d("RecalcStyleDuration"),
            "task",
            d("TaskDuration"),
            "| long tasks",
            L.length,
            "longest",
            Math.max(0, ...L),
        );
        console.log(" puts", JSON.stringify(puts));
        console.log(
            " requests",
            Object.entries(reqs)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map((x) => x.join(" "))
                .join(" ; "),
        );
    }
    flooding = false;
    await p
        .locator(".mx_RoomListPanel [role=option]", { hasText: "Group 0" })
        .first()
        .click()
        .catch(() => {});
    await p.waitForTimeout(1500);
    const frames = async (name, sel) => {
        const q = await p.locator(sel).first().boundingBox();
        await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
        await p.evaluate(() => {
            window.__f = [];
            let l = performance.now();
            const k = (t) => {
                __f.push(t - l);
                l = t;
                if (__f) window.__r = requestAnimationFrame(k);
            };
            window.__r = requestAnimationFrame(k);
        });
        for (let i = 0; i < 120; i++) {
            await p.mouse.wheel(0, i % 30 < 15 ? 120 : -120);
            await p.waitForTimeout(16);
        }
        const f = await p.evaluate(() => {
            cancelAnimationFrame(__r);
            return __f.slice(2);
        });
        f.sort((a, b) => a - b);
        console.log(
            "scroll",
            name,
            "frames",
            f.length,
            "median",
            Math.round(f[f.length >> 1]),
            "p95",
            Math.round(f[Math.floor(f.length * 0.95)]),
            "max",
            Math.round(f.at(-1)),
        );
    };
    // A phone is scrolled with a finger, which this can't.
    if (!phone)
        for (const w of ["as it is", "no wallpaper"]) {
            if (w !== "as it is")
                await p.addStyleTag({
                    content:
                        "[class*=TelematWallpaper],[class*=mx_TelematOrnament]{display:none!important} .mx_RoomView,.mx_RoomListPanel,.mx_RoomView_timeline,body,#matrixchat *{background-image:none!important;mask-image:none!important;-webkit-mask-image:none!important}",
                });
            await frames("list, " + w, ".mx_RoomListPanel [role=listbox], .mx_RoomListPanel");
            await frames("chat, " + w, ".mx_RoomView_messagePanel");
        }
    await p.screenshot({ path: (process.env.OUT || __dirname + "/out") + "/big-account.png" });
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
