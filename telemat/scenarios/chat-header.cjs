// An open chat on a messenger: its header, its beginning, its messages.
const L = require("./lib.cjs");
(async () => {
    const { p, b, R, step, row } = await L.start();
    await step("lia", async () => {
        await p.locator(`[role=option] [data-telemat-room="${R.lia[1]}"]`).last()[L.phone ? "tap" : "click"]();
        await p.waitForTimeout(2500);
    });
    if (L.phone) await p.goBack();
    await step("bob", async () => {
        await (L.phone ? row(/Bob/).tap() : row(/Bob/).click());
        await p.waitForTimeout(2000);
    });
    if (L.phone) await p.goBack();
    await step("group", async () => {
        await (L.phone ? row(/Hiking/).tap() : row(/Hiking/).click());
        await p.waitForTimeout(2000);
        await p.evaluate(() => {
            const s = document.querySelector(".mx_RoomView_messagePanel");
            s.scrollTop = 0;
        });
        await p.waitForTimeout(1500);
    });
    await step("info", async () => {
        await p
            .getByRole("button", { name: /chat info|room info/i })
            .first()
            .click({ timeout: 3000 });
        await p.waitForTimeout(1200);
    });
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
