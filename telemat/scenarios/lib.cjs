// Chats as the bridges make them, on the test homeserver, and a signed-in page. MODE=phone or desk.
// BROWSER: chromium, firefox or iphone (Safari's engine, from Playwright's container at WEBKIT, see README.md).
const { chromium, firefox, webkit, devices } = require(process.env.PW);
const BROWSER = process.env.BROWSER || "chromium";
const cp = require("child_process");
const HS = "http://127.0.0.1:8611",
    U = "http://127.0.0.1:8077/",
    P = "verapass123";
const st = Date.now();
const phone = process.env.MODE === "phone";
const api = async (m, p, t, b) => {
    for (;;) {
        const r = await fetch(HS + p, {
            method: m,
            headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) },
            body: b ? JSON.stringify(b) : undefined,
        });
        const j = await r.json();
        if (r.status === 429) {
            await new Promise((f) => setTimeout(f, (j.retry_after_ms || 500) + 50));
            continue;
        }
        if (!r.ok) console.log("API", m, p.slice(0, 80), r.status, JSON.stringify(j).slice(0, 150));
        return j;
    }
};
const mk = async (user) => {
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
    return api("POST", "/_matrix/client/v3/login", null, {
        type: "m.login.password",
        identifier: { type: "m.id.user", user },
        password: P,
    });
};
exports.api = api;
exports.st = st;
exports.phone = phone;
exports.start = async () => {
    const me = await mk("ideas" + st),
        bot = await mk("zbot" + st),
        anna = await mk("telegram_" + st),
        anna2 = await mk("whatsapp_" + st);
    const NET = { telegram: "Telegram", whatsapp: "WhatsApp", instagram: "Instagram" };
    const LOGO = {};
    for (const [n, c] of [
        ["telegram", "#29a9eb"],
        ["whatsapp", "#25d366"],
        ["instagram", "#d62976"],
    ]) {
        const r = await fetch(HS + "/_matrix/media/v3/upload?filename=" + n + ".png", {
            method: "POST",
            headers: { "authorization": "Bearer " + bot.access_token, "content-type": "image/png" },
            body: require("fs").readFileSync(`${__dirname}/${n}.png`),
        });
        LOGO[n] = (await r.json()).content_uri;
    }
    const room = async (by, name, net, topic, extra = []) => {
        const r = (
            await api("POST", "/_matrix/client/v3/createRoom", by.access_token, {
                name,
                topic,
                invite: [me.user_id, ...extra],
                initial_state: net
                    ? [
                          {
                              type: "m.bridge",
                              state_key: "x",
                              content: {
                                  bridgebot: bot.user_id,
                                  protocol: { id: net, displayname: NET[net], avatar_url: LOGO[net] },
                                  channel: { id: net + name + st },
                              },
                          },
                      ]
                    : [],
            })
        ).room_id;
        await api("POST", "/_matrix/client/v3/join/" + encodeURIComponent(r), me.access_token, {});
        return r;
    };
    const send = async (r, t, b, more = {}) =>
        (
            await api(
                "PUT",
                `/_matrix/client/v3/rooms/${encodeURIComponent(r)}/send/m.room.message/${Math.random()}`,
                t,
                { msgtype: "m.text", body: b, ...more },
            )
        ).event_id;
    const R = {};
    R.annaT = await room(anna, "Anna Berg", "telegram", "Telegram private chat · @anna · +4915112345678");
    R.annaW = await room(anna2, "Anna Berg", "whatsapp", "WhatsApp private chat · +4915112345678");
    R.bobT = await room(anna, "Bob Stone", "telegram", "Telegram private chat · @bob");
    R.bobW = await room(anna2, "Bob Stone", "whatsapp", "WhatsApp private chat");
    R.carl = await room(anna2, "Carl Long", "whatsapp", "WhatsApp private chat · +4915199999999", [bot.user_id]);
    await api("POST", "/_matrix/client/v3/join/" + encodeURIComponent(R.carl), bot.access_token, {});
    R.group = await room(anna, "Hiking club", "telegram", "");
    await send(R.bobT, anna.access_token, "See you at the lake");
    await send(R.bobW, anna2.access_token, "Wrong chat, sorry");
    await send(R.bobW, me.access_token, "No problem");
    await send(R.annaW, anna2.access_token, "Hast du morgen Zeit für einen Kaffee?");
    await send(R.annaT, anna.access_token, "I sent you the photos");
    await send(R.carl, anna2.access_token, "Where are you?");
    const lost = await send(R.carl, me.access_token, "On my way, ten minutes");
    await send(R.carl, bot.access_token, "⚠️ Your message was not bridged: timed out", {
        "msgtype": "m.notice",
        "m.relates_to": { "m.in_reply_to": { event_id: lost } },
    });
    const lost2 = await send(R.carl, me.access_token, "And a second one");
    await send(R.carl, bot.access_token, "⚠️ Your message was not bridged: unsupported message type", {
        "msgtype": "m.notice",
        "m.relates_to": { "m.in_reply_to": { event_id: lost2 } },
    });
    const space = async (n, name) =>
        (
            await api("POST", "/_matrix/client/v3/createRoom", bot.access_token, {
                name: `${name} (Seva)`,
                topic: `Your ${name} bridged chats - ${n}`,
                creation_content: { type: "m.space" },
                invite: [me.user_id],
            })
        ).room_id;
    const own1 = await space("one", "Instagram"),
        own2 = await space("two", "Instagram");
    for (const s of [own1, own2])
        await api("POST", "/_matrix/client/v3/join/" + encodeURIComponent(s), me.access_token, {});
    exports.own = [own1, own2];
    const T = "private chat · +4915155555555";
    R.lia = [];
    for (const [n, x, sp] of [
        ["telegram", "Telegram"],
        ["instagram", "Instagram", own1],
        ["instagram", "Instagram", own2],
        ["whatsapp", "WhatsApp"],
        ["telegram", "Telegram"],
    ]) {
        const r = await room(anna, "Lia van Berg", n, `${x} ${T}`);
        R.lia.push(r);
        if (sp)
            await api(
                "PUT",
                `/_matrix/client/v3/rooms/${encodeURIComponent(sp)}/state/m.space.child/${encodeURIComponent(r)}`,
                bot.access_token,
                { via: ["tabtest.local"] },
            );
        await send(r, anna.access_token, `The message on ${x}`);
        if (R.lia.length !== 2 && R.lia.length !== 5) await send(r, me.access_token, `My answer on ${x}`);
    }
    const first = await send(R.group, anna.access_token, "Welcome to the hiking club");
    await api("POST", `/_matrix/client/v3/rooms/${encodeURIComponent(R.group)}/read_markers`, me.access_token, {
        "m.fully_read": first,
        "m.read": first,
    });
    for (let i = 1; i <= 45; i++)
        await send(R.group, anna.access_token, `Plan ${i}: we meet at ${8 + (i % 4)} at the station, bring water`);
    const b =
        BROWSER === "iphone"
            ? await webkit.connect(process.env.WEBKIT || "ws://127.0.0.1:3333/")
            : BROWSER === "firefox"
              ? await firefox.launch()
              : await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--headless=new"] });
    const c = await b.newContext(
        BROWSER === "iphone"
            ? devices["iPhone 15"]
            : phone
              ? { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true }
              : { viewport: { width: 1280, height: 800 } },
    );
    // Chrome asks before a page may reach the local homeserver.
    for (const g of BROWSER === "chromium" ? ["local-network-access", "loopback-network", "notifications"] : [])
        await c.grantPermissions([g]).catch(() => {});
    const p = await c.newPage();
    // Not those of other services' pages, shown in a chat.
    p.on(
        "pageerror",
        (e) => /docs\.google|DOCS_/.test(`${e.message}${e.stack}`) || console.log("PE", e.message.slice(0, 250)),
    );
    const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
    };
    await p.route(/_synapse\/client\/telemat\//, async (r) => {
        const u = r.request().url();
        if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: cors });
        const j = (x) =>
            r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(x) });
        if (u.includes("whoami"))
            return j({
                logins: exports.own.map((space_room, i) => ({
                    id: "a" + i,
                    name: "Seva",
                    space_room,
                    profile: { username: i ? "seva_art" : "seva_hul", avatar: i ? LOGO.telegram : undefined },
                })),
            });
        if (u.endsWith("/assistant")) return j({ translate: true, summary: true, languages: ["en", "de", "cs", "uk"] });
        if (u.endsWith("/translate")) {
            await new Promise((f) => setTimeout(f, 300));
            return j({ text: "Do you have time for a coffee tomorrow?" });
        }
        if (u.endsWith("/summary")) {
            const m = JSON.parse(r.request().postData()).messages;
            await new Promise((f) => setTimeout(f, 800));
            return j({
                text: "- **Meeting:** the group meets at the station, between 8 and 11.\n- Everyone should bring water.",
                count: m.length,
            });
        }
        return r.fulfill({ status: 404, headers: cors });
    });
    const dir =
        "" +
        (process.env.OUT || __dirname + "/out") +
        "/" +
        require("path").basename(process.argv[1], ".cjs") +
        "-" +
        (phone ? "phone" : "desk") +
        "-";
    cp.execSync(`rm -f ${dir}*.png`);
    let i = 0;
    const shot = async (n) => {
        await p.waitForTimeout(700);
        const f = dir + String(i++).padStart(2, "0") + "-" + n.replace(/\W+/g, "_") + ".png";
        await p.screenshot({ path: f });
        console.log(f.split("/").pop());
    };
    await p.goto(U + "#/login");
    await p.waitForSelector("#mx_LoginForm_username", { timeout: 60000 });
    await p.fill("#mx_LoginForm_username", "ideas" + st);
    await p.fill("#mx_LoginForm_password", P);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.mxMatrixClientPeg?.get()?.isInitialSyncComplete(), null, { timeout: 90000 });
    await p.waitForTimeout(6000);
    const skip = p.getByRole("button", { name: /not now|skip|later|dismiss/i });
    for (let k = 0; k < 3 && (await skip.count()); k++) {
        await skip
            .first()
            .click({ timeout: 2000 })
            .catch(() => {});
        await p.waitForTimeout(700);
    }
    await p.addStyleTag({ content: ".mx_ToastContainer{display:none!important}" });
    const step = async (n, f) => {
        try {
            await f();
        } catch (e) {
            console.log("FAILED", n, e.message.split("\n").slice(0, 2).join(" | ").slice(0, 300));
        }
        await shot(n);
    };
    const menu = async (t) => {
        const l = p
            .locator(".mx_RoomView_MessageList .mx_EventTile", { hasText: t })
            .last()
            .locator(".mx_EventTile_body")
            .first();
        await l.scrollIntoViewIfNeeded();
        const q = await l.boundingBox();
        await p.mouse.click(q.x + 15, q.y + 8, { button: "right" });
        await p.waitForTimeout(600);
    };
    const pick = async (n) => {
        const m = p
            .getByRole("menuitem", { name: n })
            .or(p.getByRole("menuitemcheckbox", { name: n }))
            .or(p.getByRole("menuitemradio", { name: n }));
        if (!(await m.count())) {
            console.log(
                "missing",
                String(n),
                "| has:",
                (await p.getByRole("menuitem").allInnerTexts()).join(" / ").replace(/\n/g, " "),
            );
            return;
        }
        await m.first().click({ timeout: 4000 });
        await p.waitForTimeout(500);
    };
    const row = (n) => p.getByRole("option", { name: n }).first();
    return { p, b, c, R, room, me, anna, anna2, bot, send, step, menu, pick, row, shot };
};
