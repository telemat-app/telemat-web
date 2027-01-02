// Which chats are with the same person: several at once, taking one out, undo. MODE=phone or desk.
const L = require("./lib.cjs");
(async () => {
    const { p, b, R, me, anna, anna2, send, step, row, pick } = await L.start();
    const mkr = async (who, name, net) => {
        const r = (
            await L.api("POST", "/_matrix/client/v3/createRoom", who.access_token, {
                name,
                topic: net + " private chat · +49152" + Math.floor(Math.random() * 1e6),
                invite: [me.user_id],
            })
        ).room_id;
        await L.api("POST", "/_matrix/client/v3/join/" + encodeURIComponent(r), me.access_token, {});
        await send(r, who.access_token, "Hi from " + name);
        return r;
    };
    await mkr(anna, "Софія Россі", "Telegram");
    await mkr(anna2, "Sofia", "WhatsApp");
    await mkr(anna2, "Sofiia R.", "WhatsApp");
    await mkr(anna, "Bobby Stone", "Telegram");
    await p.waitForTimeout(1500);
    const rows = () =>
        p.evaluate(() =>
            [...document.querySelectorAll(".mx_RoomListPanel [role=option]")]
                .map((r) => r.innerText.replace(/\n+/g, " | "))
                .join("\n  "),
        );
    const open = async (n) => {
        const q = await row(n).boundingBox();
        await p.mouse.click(q.x + 120, q.y + 20, { button: "right" });
        await p.waitForTimeout(600);
        await pick(/Same person/);
        await p.waitForTimeout(600);
    };
    const tick = async (n) =>
        p.locator(".mx_TelematSamePersonDialog_person", { hasText: n }).first().click({ timeout: 3000 });
    await step("open", async () => open(/Софія/));
    await step("picked", async () => {
        await tick(/Sofia/);
        await tick(/Sofiia/);
    });
    await step("search", async () => {
        await p.locator(".mx_TelematSamePersonDialog input[type=search]").fill("боб");
    });
    await step("joined", async () => {
        await p.locator(".mx_TelematSamePersonDialog input[type=search]").fill("");
        await p.getByRole("button", { name: /Put 3/ }).click({ timeout: 3000 });
        await p.waitForTimeout(900);
        console.log("  " + (await rows()));
    });
    await step("again", async () => open(/Sofi|Соф/));
    await step("one out", async () => {
        await tick("Sofia");
        await p.getByRole("button", { name: /Put 2/ }).click({ timeout: 3000 });
        await p.waitForTimeout(900);
        console.log("  " + (await rows()));
    });
    await step("undone", async () => {
        await p.getByRole("button", { name: /undo/i }).click({ timeout: 3000 });
        await p.waitForTimeout(900);
        console.log("  " + (await rows()));
    });
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
