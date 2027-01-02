// Links to things on other services, which are shown in the chat on a click. Needs the internet.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step, row, R, send, anna2 } = await L.start();
    const t = { timeout: 8000 };
    for (const text of [
        "The budget: https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0",
        "Look at this https://youtu.be/aqz-KE-bpKQ",
        "Fixed in https://github.com/matrix-org/matrix-spec/pull/1000",
    ])
        await send(R.bobW, anna2.access_token, text);
    const card = (service) => p.locator(`.mx_TelematLinked_card[data-service="${service}"]`);
    await step("cards", async () => {
        await row("Bob Stone").click(t);
        await card("github").waitFor(t);
        if ((await p.locator(".mx_TelematLinked iframe").count()) > 0) throw new Error("Loaded without being asked");
    });
    await step("github", async () => {
        await card("github").getByRole("button", { name: "Show here" }).click(t);
        await p.locator(".mx_TelematLinked_github strong").waitFor(t);
    });
    await step("google", async () => {
        await card("github").getByRole("button", { name: "Hide" }).click(t);
        await card("google").getByRole("button", { name: "Show here" }).click(t);
        await p.waitForTimeout(5000);
        await card("google").scrollIntoViewIfNeeded();
    });
    await step("youtube", async () => {
        await card("youtube").getByRole("button", { name: "Show here" }).click(t);
        await p.waitForTimeout(5000);
        await card("youtube").scrollIntoViewIfNeeded();
    });
    await b.close();
})();
