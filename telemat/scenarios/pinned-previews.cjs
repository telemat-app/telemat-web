// Pinned chats in the list, just after signing in, after a reload, and after an opening. MODE=phone or desk.
const L = require("./lib.cjs");
(async () => {
    const { p, b, R, me, anna, anna2, send, step, row } = await L.start();
    const tag = (r, o) =>
        L.api(
            "PUT",
            `/_matrix/client/v3/user/${encodeURIComponent(me.user_id)}/rooms/${encodeURIComponent(r)}/tags/m.favourite`,
            me.access_token,
            { order: o },
        );
    await tag(R.carl, 0.1);
    await tag(R.group, 0.2);
    await tag(R.annaT, 0.3);
    const rows = () =>
        p.evaluate(() =>
            [...document.querySelectorAll(".mx_RoomListPanel [role=option]")].map((r) =>
                r.innerText.replace(/\n+/g, " | "),
            ),
        );
    await step("pinned", async () => {
        await p.waitForTimeout(1500);
        console.log((await rows()).join("\n"));
    });
    for (const n of [1, 2]) {
        await step("reload" + n, async () => {
            await p.reload();
            await p.waitForFunction(() => window.mxMatrixClientPeg?.get()?.isInitialSyncComplete(), null, {
                timeout: 90000,
            });
            await p.waitForTimeout(5000);
            console.log("-- reload\n" + (await rows()).join("\n"));
        });
    }
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
