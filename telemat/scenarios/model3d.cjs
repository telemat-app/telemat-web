// A point cloud, attached and sent: its picture in the chat, and the viewer. MODEL=<file> for a real one.
const L = require("./lib.cjs");
const fs = require("fs");
const path = require("path");
(async () => {
    const { p, b, step, row, R, send, anna } = await L.start();
    const t = { timeout: 8000 };
    // A small house of coloured points.
    const points = [];
    for (let i = 0; i < 6000; i++) {
        const [u, v] = [Math.random() * 4 - 2, Math.random() * 3 - 1.5];
        if (i % 3 === 0) points.push([u, v, 0, 90, 150, 80]);
        else if (i % 3 === 1) points.push([u / 2, i % 2 ? 0.7 : -0.7, v + 1.5, 220, 200, 170]);
        else points.push([u / 2, v / 2, 3 + 0.8 * (1 - Math.abs(v) / 1.5), 180, 70, 60]);
    }
    const header = ["ply", "format ascii 1.0", `element vertex ${points.length}`]
        .concat(["x", "y", "z"].map((n) => `property float ${n}`))
        .concat(
            ["red", "green", "blue"].map((n) => `property uchar ${n}`),
            "end_header",
        );
    const file = process.env.MODEL || path.join(process.env.OUT || __dirname + "/out", "house.ply");
    if (!process.env.MODEL) fs.writeFileSync(file, [...header, ...points.map((q) => q.join(" "))].join("\n") + "\n");
    (void R, send, anna);

    await step("attached", async () => {
        await row("Bob Stone").click(t);
        await p.waitForTimeout(1500);
        await p.locator('input[type="file"]').first().setInputFiles(file);
        await p.waitForTimeout(1500);
    });
    await step("sent", async () => {
        const upload = p.getByRole("button", { name: /^(send|upload)/i }).first();
        await upload.click(t);
        await p.locator(".mx_TelematModel img").waitFor(t);
    });
    await step("opened", async () => {
        await p.locator(".mx_TelematModel").click(t);
        await p.getByText(/points$/).waitFor(t);
    });
    await step("turned", async () => {
        const box = await p.locator(".mx_TelematModelDialog_canvas").boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x - 120, y + 60, { steps: 6 });
        await p.mouse.up();
        await p.mouse.wheel(0, -500);
    });
    await step("closed", () => p.getByRole("button", { name: "Close" }).click(t));
    await b.close();
})();
