// Two taps on a message react to it, and two more take that back. On a phone only.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step, row } = await L.start();
    if (!L.phone) return void (await b.close());
    const t = { timeout: 8000 };
    const message = p.locator(".mx_RoomView .mx_EventTile_body", { hasText: "Wrong chat, sorry" }).first();
    const twice = async () => {
        await p.waitForTimeout(600);
        const box = await message.boundingBox();
        await p.touchscreen.tap(box.x + 20, box.y + 8);
        await p.touchscreen.tap(box.x + 22, box.y + 9);
    };
    const heart = p.locator(".mx_RoomView").getByText("❤️").first();
    await step("open", async () => {
        await row("Bob Stone").click(t);
        await message.waitFor(t);
    });
    await step("reacted", async () => {
        await twice();
        await heart.waitFor(t);
    });
    await step("taken back", async () => {
        await twice();
        await heart.waitFor({ state: "detached", ...t });
    });
    await b.close();
})();
