// A messenger's tab: its menu, pressing it again, and a community among its chats.
const L = require("./lib.cjs");
(async () => {
    const { p, b, R, bot, me, anna, send, step } = await L.start();
    const t = { timeout: 5000 };
    const api = (method, path, body) => L.api(method, `/_matrix/client/v3/${path}`, bot.access_token, body);
    const child = (space, room) =>
        api("PUT", `rooms/${encodeURIComponent(space)}/state/m.space.child/${encodeURIComponent(room)}`, {
            via: ["tabtest.local"],
        });
    const space = async (name, topic) => {
        const { room_id } = await api("POST", "createRoom", {
            name,
            topic,
            creation_content: { type: "m.space" },
            invite: [me.user_id],
        });
        await L.api("POST", `/_matrix/client/v3/join/${encodeURIComponent(room_id)}`, me.access_token, {});
        return room_id;
    };
    const expect = (what, found, expected) => {
        if (JSON.stringify(found) !== JSON.stringify(expected)) throw new Error(`${what}: ${JSON.stringify(found)}`);
    };
    const tab = () =>
        p
            .locator(".mx_SpaceButton")
            .filter({ has: p.locator("[aria-label*=WhatsApp], svg, img") })
            .filter({ hasText: /^$|./ })
            .and(p.getByLabel(/WhatsApp/))
            .first();
    const menuItems = async () => (await p.getByRole("menuitem").allInnerTexts()).map((text) => text.trim());
    const page = () => p.evaluate(() => location.hash);
    const whatsapp = await space("WhatsApp (Seva)", "Your WhatsApp bridged chats - Seva");
    const community = await space("The house", "");
    await child(whatsapp, community);
    await child(whatsapp, R.carl);
    for (const room of [R.annaW, R.bobW]) {
        await child(whatsapp, room);
        await child(community, room);
    }
    await send(R.carl, bot.access_token, "Newest");
    await p.waitForTimeout(2500);
    await step("messenger", async () => {
        await tab().click(t);
        await p.waitForTimeout(800);
    });
    await step("pressed again", async () => {
        const before = await page();
        await tab().click(t);
        await p.waitForTimeout(800);
        expect("page", await page(), before);
        if (await p.locator(".mx_SpaceRoomView").count()) throw new Error("It opened the community's page");
    });
    await step("messenger menu", async () => {
        await tab().click({ ...t, button: "right" });
        await p.waitForTimeout(400);
        expect("menu", await menuItems(), ["Mark all as read", "Accounts and connection"]);
    });
    await p.keyboard.press("Escape");
    await step("community menu", async () => {
        const row = await p
            .getByRole("option", { name: /The house/ })
            .first()
            .boundingBox();
        await p.mouse.click(row.x + 120, row.y + 20, { button: "right" });
        await p.waitForTimeout(500);
        expect("menu", await menuItems(), ["Mark all as read", "Show only this community", "Archive all 2 chats"]);
    });
    await step("only the community", async () => {
        await p.getByRole("menuitem", { name: "Show only this community" }).click(t);
        await p.waitForTimeout(600);
    });
    await b.close();
})();
