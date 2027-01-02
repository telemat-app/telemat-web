const L = require("./lib.cjs");
(async () => {
    const { p, b, R, me, anna, step, row, send } = await L.start();
    const set = (c) => p.evaluate((c) => mxMatrixClientPeg.get().setAccountData("app.telemat.settings", c), c);
    await L.api(
        "PUT",
        `/_matrix/client/v3/user/${encodeURIComponent(me.user_id)}/rooms/${encodeURIComponent(R.annaT)}/tags/m.favourite`,
        me.access_token,
        { order: 0.5 },
    );
    const open = () =>
        p.evaluate(() =>
            mxDispatcher.dispatch({ action: "view_user_settings", initialTabId: "USER_TELEMAT_CALM_TAB" }),
        );
    await step("calmtab", async () => {
        await open();
        await p.waitForTimeout(1500);
    });
    await step("focus", async () => {
        await p
            .getByRole("button", { name: /^1 hour/ })
            .or(p.getByRole("switch", { name: /^1 hour/ }))
            .or(p.getByText("1 hour", { exact: true }))
            .first()
            .click();
        await p.waitForTimeout(1200);
        console.log(
            JSON.stringify(
                await p.evaluate(() => mxMatrixClientPeg.get().getAccountData("app.telemat.settings")?.getContent()),
            ),
        );
    });
    await step("focuslist", async () => {
        await p.keyboard.press("Escape");
        await p.waitForTimeout(800);
    });
    await step("endfocus", async () => {
        await p.getByRole("button", { name: "End", exact: true }).click();
        await p.waitForTimeout(1200);
    });
    const h = new Date().getHours(),
        t = (n) => String((n + 24) % 24).padStart(2, "0") + ":00";
    await step("evening", async () => {
        await set({ calm: { evening: { from: t(h - 1), to: t(h + 2) } } });
        await p.waitForTimeout(1200);
        await row(/Hiking/).click();
        await p.waitForTimeout(2000);
        if (L.phone) {
            await p.goBack();
            await p.waitForTimeout(800);
        }
    });
    await step("names", async () => {
        await set({ calm: { hide_previews: true, dots: true } });
        await p.waitForTimeout(1200);
    });
    await step("eveningchat", async () => {
        await set({ calm: { evening: { from: t(h - 1), to: t(h + 2) } } });
        if (L.phone) await row(/Hiking/).click();
        await p.waitForTimeout(1500);
    });
    await step("eveningdark", async () => {
        await p.evaluate(() => {
            mxSettingsStore.setValue("use_system_theme", null, "device", false);
            return mxSettingsStore.setValue("theme", null, "device", "dark");
        });
        await p.waitForTimeout(1500);
    });
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
