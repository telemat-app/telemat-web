// Something written and not sent moves its chat up and is shown in its row; once sent or cleared, it's gone from there.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step } = await L.start();
    const row = (name) => p.locator(".mx_RoomListItemView").filter({ hasText: name }).first();
    const open = async (name) => {
        await row(name).click({ timeout: 4000 });
        await p.waitForTimeout(1500);
    };
    const write = async (text) => {
        await p.locator("[contenteditable=true]").first().click();
        await p.keyboard.type(text);
        await p.waitForTimeout(500);
    };
    const leave = async () => {
        if (L.phone) await p.goBack();
        else await open("Carl Long");
        await p.waitForTimeout(1200);
    };
    const rows = async () =>
        (await p.locator(".mx_RoomListItemView").allInnerTexts()).slice(0, 4).map((t) => t.replace(/\n+/g, " | "));
    const expect = async (what, is) => {
        const now = await rows();
        console.log(what, JSON.stringify(now));
        if (!is(now)) console.log("FAILED", what);
    };
    await step("written and left", async () => {
        await open("Bob Stone");
        await write("Shall we take the boat?");
        await leave();
        await expect("draft", (r) => r.some((t) => t.includes("Bob Stone") && t.includes("Draft: Shall we take")));
        await expect("first", (r) => r[0].includes("Bob Stone"));
    });
    await step("cleared", async () => {
        await open("Bob Stone");
        await p.locator("[contenteditable=true]").first().click();
        await p.keyboard.press("Control+A");
        await p.keyboard.press("Backspace");
        await leave();
        await expect("cleared", (r) => !r.some((t) => t.includes("Draft:")));
    });
    await b.close();
})();
