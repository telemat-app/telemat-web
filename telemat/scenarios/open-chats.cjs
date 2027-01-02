// Opening one chat after another by tapping: each shows its name at the top, not the toolbar of a message.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step, row } = await L.start();
    for (const name of [/Bob/, /Hiking/, /Carl/, /Anna/]) {
        await step("open " + name.source, async () => {
            await (L.phone ? row(name).tap() : row(name).click());
            await p.waitForTimeout(2000);
            const title = await p.evaluate(() => {
                const heading = document.querySelector(".mx_RoomHeader_heading");
                const box = heading?.getBoundingClientRect();
                const top = box && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
                return top && heading.contains(top) ? heading.innerText : undefined;
            });
            if (!title || !name.test(title)) console.log("FAILED", name.source, "isn't at the top, but", title);
        });
        if (L.phone) await p.evaluate(() => history.back());
        await p.waitForTimeout(900);
    }
    await b.close();
})().catch((e) => {
    console.log(e.stack.slice(0, 900));
    process.exit(1);
});
