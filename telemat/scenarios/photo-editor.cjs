// A photo in the message box, edited over the chat: cropped, turned, drawn and written on, and edited again.
const L = require("./lib.cjs");
const fs = require("fs");
const path = require("path");
(async () => {
    const { p, b, step, row } = await L.start();
    const t = { timeout: 8000 };
    const file = path.join(process.env.OUT || __dirname + "/out", "photo.png");
    const made = await p.evaluate(() => {
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = [1200, 800];
        const c = canvas.getContext("2d");
        const sky = c.createLinearGradient(0, 0, 0, 800);
        sky.addColorStop(0, "#5fa8ff");
        sky.addColorStop(0.6, "#ffe0b0");
        c.fillStyle = sky;
        c.fillRect(0, 0, 1200, 800);
        c.fillStyle = "#2f6f4f";
        c.fillRect(0, 560, 1200, 240);
        c.fillStyle = "#fff3c0";
        c.arc(900, 200, 80, 0, 7);
        c.fill();
        return canvas.toDataURL("image/png").split(",")[1];
    });
    fs.writeFileSync(file, Buffer.from(made, "base64"));
    const button = (name) => p.locator(".mx_TelematPhotoEditor").getByRole("button", { name, exact: true });
    const canvas = p.locator(".mx_TelematPhotoEditor canvas");
    const drag = async (from, to) => {
        const box = await canvas.boundingBox();
        const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height];
        await p.mouse.move(...at(from));
        await p.mouse.down();
        await p.mouse.move(...at(to), { steps: 8 });
        await p.mouse.up();
        await p.waitForTimeout(200);
    };
    const tile = p.locator(".mx_TelematAttachments_media");
    const size = () =>
        p.locator(".mx_TelematAttachments_media img").evaluate((i) => `${i.naturalWidth}x${i.naturalHeight}`);

    await step("attached", async () => {
        await row("Bob Stone").click(t);
        await p.waitForTimeout(1500);
        await p.locator('input[type="file"]').first().setInputFiles(file);
        await tile.waitFor(t);
    });
    await step("open", async () => {
        await tile.click(t);
        await canvas.waitFor(t);
    });
    await step("drawn", async () => {
        await button("Draw").click(t);
        await drag([0.2, 0.3], [0.5, 0.6]);
        await drag([0.5, 0.3], [0.2, 0.6]);
    });
    await step("written", async () => {
        await button("Write").click(t);
        await drag([0.6, 0.7], [0.6, 0.7]);
        await p.getByPlaceholder("Write on the photo").fill("By the lake");
        await p.keyboard.press("Enter");
    });
    await step("cropped", async () => {
        await button("Crop and turn").click(t);
        await drag([0.005, 0.005], [0.15, 0.2]);
        await button("Turn to the left").click(t);
    });
    await step("done", async () => {
        await button("Done").click(t);
        await canvas.waitFor({ state: "detached", ...t });
        await p.waitForTimeout(500);
        console.log("size", await size());
        if ((await size()) !== "644x1026") throw new Error(`Not as it was cropped: ${await size()}`);
    });
    await step("again", async () => {
        await tile.click(t);
        await canvas.waitFor(t);
        await button("Undo").waitFor(t);
    });
    await b.close();
})();
