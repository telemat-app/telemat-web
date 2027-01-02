// Searching for chats: a person is one result with a button for each chat, and the chat found is shown in the list.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step } = await L.start();
    const t = { timeout: 5000 };
    const results = () =>
        p.evaluate(() =>
            [...document.querySelectorAll("[id^=mx_SpotlightDialog_button_result_][role=option]")].map(
                (r) =>
                    `${r.querySelector(".mx_SpotlightDialog_result_name")?.innerText} x${r.querySelectorAll(".mx_TelematResultChats button").length}`,
            ),
        );
    const search = async (text) => {
        await p.evaluate(() => mxDispatcher.fire("open_spotlight"));
        await p.locator("[data-testid=spotlight-search], .mx_SpotlightDialog input").first().fill(text, t);
        await p.waitForTimeout(900);
    };
    const expect = (what, found, expected) => {
        if (JSON.stringify(found) !== JSON.stringify(expected))
            throw new Error(`${what}: ${JSON.stringify(found)} instead of ${JSON.stringify(expected)}`);
    };
    const isInView = (name) =>
        p.evaluate((n) => {
            const row = [...document.querySelectorAll(".mx_RoomListPanel [role=option]")].find((r) =>
                r.innerText.includes(n),
            );
            const box = row?.getBoundingClientRect();
            return !!box && box.top >= 0 && box.bottom <= innerHeight;
        }, name);
    await step("one result per person", async () => {
        await search("anna");
        expect("results", await results(), ["Anna Berg x2"]);
    });
    await step("menu", async () => {
        const box = await p.locator("[id^=mx_SpotlightDialog_button_result_]").first().boundingBox();
        await p.mouse.click(box.x + 90, box.y + 15, { button: "right" });
        await p.getByText("Show in chat list").waitFor(t);
    });
    await step("shown in the list", async () => {
        await p.getByText("Show in chat list").click(t);
        await p.waitForTimeout(600);
        expect("in view", await isInView("Anna Berg"), true);
    });
    await step("opened from search", async () => {
        await search("lia");
        expect("results", await results(), ["Lia van Berg x5"]);
        await p.locator(".mx_TelematResultChats button").nth(1).click(t);
        await p.waitForTimeout(1500);
    });
    if (L.phone)
        await step("back in the list", async () => {
            await p.evaluate(() => mxDispatcher.dispatch({ action: "view_home_page" }));
            await p.waitForTimeout(1000);
            expect("in view", await isInView("Lia van Berg"), true);
        });
    await b.close();
})();
