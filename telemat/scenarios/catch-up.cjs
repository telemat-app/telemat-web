// Opening the app after a long time in which much has come in, on a phone that doesn't give it long: what's new is there
// at once, and what was caught up isn't asked for again.
const L = require("./lib.cjs");
const SLOW_MS = 12000;
(async () => {
    const { p, b, c, R, me, anna, send, step } = await L.start();
    const list = () => p.evaluate(() => document.querySelector(".mx_RoomListPanel")?.innerText ?? "");
    const since = [];
    // Long after: the full sync takes its time, as with a thousand new chats.
    const comeBack = async (page) => {
        await page.route(/\/_matrix\/client\/v3\/sync\?.*since=/, async (route) => {
            const url = new URL(route.request().url());
            const isFirst = !since.some((s) => s.page === page);
            since.push({ page, token: url.searchParams.get("since"), filter: url.searchParams.get("filter") });
            if (isFirst) await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
            await route.continue().catch(() => {});
        });
        await page.goto("http://127.0.0.1:8077/#/home");
    };
    const makeOld = (page) =>
        page.evaluate(() => {
            for (const key of Object.keys(localStorage))
                if (key.includes("telemat_synced_at")) localStorage.setItem(key, "1");
            localStorage.setItem("telemat_synced_at", "1");
        });
    await step("before", async () => {
        await p.evaluate(() => window.mxMatrixClientPeg.get().store.save(true));
    });
    await makeOld(p);
    await p.goto("about:blank");
    await send(R.group, anna.access_token, "The newest plan: we meet at noon");
    const tag = `/_matrix/client/v3/user/${encodeURIComponent(me.user_id)}/rooms/${encodeURIComponent(R.carl)}/tags/m.favourite`;
    await L.api("PUT", tag, me.access_token, {});

    await step("soon after opening", async () => {
        await comeBack(p);
        const start = Date.now();
        await p.waitForFunction(
            () => document.querySelector(".mx_RoomListPanel")?.innerText.includes("The newest plan"),
            null,
            { timeout: 20000 },
        );
        const took = Date.now() - start;
        console.log(`new message shown after ${took} ms, the full sync answers after ${SLOW_MS}`);
        if (took >= SLOW_MS) throw new Error("It waited for the full sync");
        const first = (await list()).split("\n").filter(Boolean);
        console.log("pinned first:", first.indexOf("Carl Long") < first.indexOf("Hiking club"));
    });
    await step("caught up", async () => {
        await p.waitForFunction(() => window.mxMatrixClientPeg.get().getSyncState() === "SYNCING", null, {
            timeout: 40000,
        });
        await p.waitForTimeout(1500);
    });
    const messages = await p.evaluate((id) => {
        const events = window.mxMatrixClientPeg.get().getRoom(id).getLiveTimeline().getEvents();
        const ids = events.map((e) => e.getId());
        return { count: ids.length, unique: new Set(ids).size, last: events.at(-1).getContent().body };
    }, R.group);
    console.log("in the group:", JSON.stringify(messages));
    if (messages.count !== messages.unique) console.log("FAILED messages twice");
    await p.goto("about:blank");
    await step("opened again", async () => {
        const before = since.length;
        await p.goto("http://127.0.0.1:8077/#/home");
        await p.waitForTimeout(6000);
        if (since[before].token === since[0].token) throw new Error("It starts from the same point again");
        console.log("went on from a later point");
    });
    await b.close();
})();
