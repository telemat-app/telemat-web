// Every page of the settings, whole. TABS to pick some.
const L = require("./lib.cjs");
const cp = require("child_process");
(async () => {
    const { p, b } = await L.start();
    const m = L.phone ? "phone" : "desk";
    const D = `${process.env.OUT || __dirname + "/out"}/settings-${m}-`;
    cp.execSync(`rm -f ${D}*.png`);
    const T = (
        process.env.TABS ||
        "ACCOUNT,ACCOUNTS,SESSION_MANAGER,APPEARANCE,CALM,NOTIFICATIONS,PREFERENCES,SIDEBAR,VOICE,SECURITY,ENCRYPTION,HELP"
    ).split(",");
    const ids = await p.evaluate(() => 1);
    await p.setViewportSize(L.phone ? { width: 390, height: 760 } : { width: 1280, height: 800 });
    await p.evaluate(() => mxDispatcher.dispatch({ action: "view_user_settings" }));
    await p.waitForTimeout(1500);
    await p.screenshot({ path: D + "00-list.png" });
    const tabs = await p.locator(".mx_TabbedView_tabLabel").allInnerTexts();
    console.log(tabs.join(" | "));
    await p.setViewportSize(L.phone ? { width: 390, height: 2600 } : { width: 1280, height: 2400 });
    await p.waitForTimeout(500);
    for (let i = 0; i < tabs.length; i++) {
        if (process.env.TABS && !T.includes(tabs[i].trim())) continue;
        if (L.phone && !(await p.locator(".mx_TabbedView_tabLabel").first().isVisible())) {
            await p
                .getByRole("button", { name: /back/i })
                .first()
                .click({ timeout: 3000 })
                .catch(() => {});
            await p.waitForTimeout(400);
        }
        await p
            .locator(".mx_TabbedView_tabLabel")
            .nth(i)
            .click({ timeout: 4000 })
            .catch((e) => console.log("no", tabs[i]));
        await p.waitForTimeout(1300);
        const d = await p.locator(".mx_Dialog").boundingBox();
        await p.screenshot({
            path: D + String(i + 1).padStart(2, "0") + "-" + tabs[i].trim().replace(/\W+/g, "_") + ".png",
            clip: d || undefined,
        });
    }
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
