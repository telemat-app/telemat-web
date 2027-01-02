// People with several messengers, own names, backgrounds on the main page. MODE=phone or desk.
const L = require("./lib.cjs");
(async () => {
    const { p, b, R, me, anna, anna2, send, step, row, pick } = await L.start();
    const rows = () =>
        p.evaluate(() =>
            [...document.querySelectorAll(".mx_RoomListPanel [role=option]")].map((r) =>
                r.innerText.replace(/\n+/g, " | "),
            ),
        );
    const tag = (r, o) =>
        L.api(
            "PUT",
            `/_matrix/client/v3/user/${encodeURIComponent(me.user_id)}/rooms/${encodeURIComponent(r)}/tags/m.favourite`,
            me.access_token,
            { order: o },
        );
    await L.api(
        "PUT",
        `/_matrix/client/v3/rooms/${encodeURIComponent(R.carl)}/send/m.room.message/x1`,
        anna2.access_token,
        { msgtype: "m.image", body: "", url: "mxc://x/y" },
    );
    await tag(R.carl, 0.1);
    const open = () =>
        p.evaluate(
            () =>
                document.querySelector(".mx_RoomHeader_heading, .mx_RoomHeader")?.innerText.replace(/\n/g, " ") +
                " " +
                location.hash.slice(0, 20),
        );
    const back = async () => {
        if (L.phone) {
            await p.goBack();
            await p.waitForTimeout(700);
        }
    };
    const line = (r) => p.locator(`[data-telemat-room="${r}"]`);
    await step("list", async () => {
        await p.waitForTimeout(1500);
        console.log((await rows()).join("\n"));
    });
    await step("whatsapp", async () => {
        await line(R.annaW).click({ position: { x: 90, y: 14 } });
        await p.waitForTimeout(1800);
        console.log("W", R.annaW.slice(0, 8), await open());
    });
    await back();
    await step("telegram", async () => {
        await line(R.annaT).click({ position: { x: 90, y: 14 } });
        await p.waitForTimeout(1500);
        console.log("T", R.annaT.slice(0, 8), await open());
    });
    await back();
    await step("name", async () => {
        const q = await row(/Anna/).boundingBox();
        await p.mouse.click(q.x + 120, q.y + 20, { button: "right" });
        await p.waitForTimeout(600);
        await pick(/Your own name/);
        await p.waitForTimeout(500);
        await p.keyboard.type("Mum");
    });
    await step("named", async () => {
        await p.keyboard.press("Enter");
        await p.waitForTimeout(1500);
        console.log((await rows()).join("\n"));
    });
    await step("chatbg", async () => {
        const q = await row(/Hiking/).boundingBox();
        await p.mouse.click(q.x + 120, q.y + 20, { button: "right" });
        await p.waitForTimeout(600);
        await pick(/Background/);
        await p.waitForTimeout(900);
        await p.getByRole("radio", { name: /Lucky clouds/ }).click();
        await p.waitForTimeout(700);
        await p.keyboard.press("Escape");
    });
    await step("chatbgopen", async () => {
        await row(/Hiking/).click();
        await p.waitForTimeout(2000);
    });
    await back();
    await step("rich", async () => {
        await p.evaluate(() => {
            const c = mxMatrixClientPeg.get();
            return c.setAccountData("app.telemat.settings", {
                ...c.getAccountData("app.telemat.settings")?.getContent(),
                wallpaper: { id: "bukhara", strength: "rich", hourly: false },
            });
        });
        await p.waitForTimeout(1500);
        if (!L.phone) await p.evaluate(() => mxDispatcher.dispatch({ action: "view_home_page" }));
        await p.waitForTimeout(1200);
    });
    await step("dark", async () => {
        await p.evaluate(() => {
            mxSettingsStore.setValue("use_system_theme", null, "device", false);
            return mxSettingsStore.setValue("theme", null, "device", "dark");
        });
        await p.waitForTimeout(1800);
    });
    await step("darkchat", async () => {
        await line(R.annaT).click({ position: { x: 90, y: 14 } });
        await p.waitForTimeout(1800);
    });
    if (L.phone)
        await step("phoneinfo", async () => {
            await p.goBack();
            await p.waitForTimeout(600);
            await row(/Carl/).tap();
            await p.waitForTimeout(1500);
            await p.goBack();
            await p.waitForTimeout(800);
        });
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
