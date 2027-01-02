// Coming back to 1,400 new chats at once, at the speed of a phone: how long the app doesn't react, and how long it takes.
const L = require("./lib.cjs");
const N = +(process.env.ROOMS || 1400);
const LONGEST_MS = 1500;
(async () => {
    const { p, b, c, R, me, step } = await L.start();
    const own = me.user_id;
    let n = 0;
    const event = (type, sender, content, ts, state_key) => ({
        type,
        sender,
        content,
        event_id: `$much${n++}`,
        origin_server_ts: ts,
        ...(state_key === undefined ? {} : { state_key }),
    });
    const room = (i) => {
        const net = ["telegram", "whatsapp"][i % 2];
        const bot = `@${net}bot:tabtest.local`;
        const isGroup = i % 3 === 0;
        const people = Array.from({ length: isGroup ? 8 : 1 }, (_, k) => `@${net}_${i * 100 + k}:tabtest.local`);
        const ts = Date.now() - 86400e3 - i * 3600e3;
        const state = [
            event("m.room.create", bot, { room_version: "10", creator: bot }, ts, ""),
            event("m.room.power_levels", bot, { users: { [bot]: 100 } }, ts, ""),
            event("m.room.name", bot, { name: isGroup ? `Group ${i}` : `Person ${i}` }, ts, ""),
            event("m.room.topic", bot, { topic: isGroup ? "" : `Telegram private chat · @p${i}` }, ts, ""),
            event("m.room.join_rules", bot, { join_rule: "invite" }, ts, ""),
            event(
                "m.bridge",
                bot,
                { bridgebot: bot, protocol: { id: net, displayname: net }, channel: { id: "" + i } },
                ts,
                "x",
            ),
            ...[bot, own, ...people].map((id) =>
                event("m.room.member", id, { membership: "join", displayname: id.slice(1, 12) }, ts, id),
            ),
        ];
        return {
            summary: { "m.joined_member_count": people.length + 2 },
            state: { events: [] },
            state_after: { events: state },
            timeline: {
                events: Array.from({ length: 6 }, (_, k) =>
                    event(
                        "m.room.message",
                        people[k % people.length],
                        { msgtype: "m.text", body: `Message ${k} in ${i}, with some words to it` },
                        ts + k * 1000,
                    ),
                ),
                limited: true,
                prev_batch: "p",
            },
            ephemeral: { events: [] },
            account_data: { events: [] },
            unread_notifications: { notification_count: 0, highlight_count: 0 },
        };
    };
    await step("before", () => p.evaluate(() => window.mxMatrixClientPeg.get().store.save(true)));
    await p.evaluate(() => localStorage.setItem("telemat_synced_at", "1"));
    await p.goto("about:blank");

    let isFirst = true;
    await p.route(/\/_matrix\/client\/v3\/sync\?.*since=/, async (route) => {
        if (!isFirst) return route.continue().catch(() => {});
        isFirst = false;
        const response = await route.fetch();
        const body = await response.json();
        body.rooms ??= {};
        body.rooms.join = {
            ...Object.fromEntries(Array.from({ length: N }, (_, i) => [`!much${i}:tabtest.local`, room(i)])),
            ...body.rooms.join,
        };
        await route.fulfill({ response, body: JSON.stringify(body) });
    });
    await p.addInitScript(() => {
        window.longest = 0;
        window.blocked = 0;
        let last = performance.now();
        setInterval(() => {
            const now = performance.now();
            const late = now - last - 50;
            if (window.isMeasuring && late > 50) {
                window.blocked += late;
                window.longest = Math.max(window.longest, late);
            }
            last = now;
        }, 50);
    });
    const cdp = await c.newCDPSession(p);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await step("taking them in", async () => {
        await p.goto("http://127.0.0.1:8077/#/home");
        await p.waitForFunction(() => window.mxMatrixClientPeg?.get()?.getRooms().length > 5, null, { timeout: 60000 });
        await p.evaluate(() => (window.isMeasuring = true));
        const start = Date.now();
        await p.waitForFunction((count) => window.mxMatrixClientPeg.get().getRooms().length >= count, N, {
            timeout: 240000,
        });
        await p.waitForTimeout(3000);
        const { longest, blocked } = await p.evaluate(() => ({ longest: window.longest, blocked: window.blocked }));
        console.log(
            `all in after ${Date.now() - start - 3000} ms; longest freeze ${Math.round(longest)} ms, ${Math.round(blocked)} ms in all`,
        );
        if (longest > LONGEST_MS) throw new Error(`It froze for ${Math.round(longest)} ms`);
    });
    await b.close();
})();
