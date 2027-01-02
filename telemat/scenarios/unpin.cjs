// Pins chats and unpins them from the menu of their rows: one chat, a group, and a person's row with several chats.
const L = require("./lib.cjs");
(async () => {
    const { p, b, step } = await L.start();
    const row = (name) =>
        p
            .locator(".mx_RoomListItemView, [data-testid='room-list-item'], [role='option'], [role='treeitem']")
            .filter({ hasText: name })
            .first();
    const menu = async (name, item) => {
        const box = await row(name).boundingBox();
        await p.mouse.click(box.x + 150, box.y + 20, { button: "right" });
        await p
            .getByRole("menuitem", { name: item })
            .or(p.getByRole("menuitemcheckbox", { name: item }))
            .first()
            .click({ timeout: 4000 });
        await p.waitForTimeout(1500);
    };
    const pinned = (name) =>
        p.evaluate(
            (n) =>
                window.mxMatrixClientPeg
                    .get()
                    .getRooms()
                    .filter((r) => r.name.includes(n))
                    .map((r) => Object.keys(r.tags)),
            name,
        );
    for (const name of ["Hiking club", "Carl Long", "Anna Berg"]) {
        await step(`pin ${name}`, () => menu(name, /favourite|pin/i));
        console.log("pinned", name, JSON.stringify(await pinned(name)));
        await step(`unpin ${name}`, () => menu(name, /favourite|pin/i));
        console.log("unpinned", name, JSON.stringify(await pinned(name)));
    }
    await b.close();
})();
