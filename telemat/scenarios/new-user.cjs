// Someone new, without any chat: the first screens, and connecting a messenger, with the bridges' answers made up.
const { chromium } = require(process.env.PW);
const cp = require("child_process");
const HS = "http://127.0.0.1:8611",
    U = "http://127.0.0.1:8077/",
    P = "verapass123";
const phone = process.env.MODE === "phone";
const user = "newbie" + Date.now();
const out = `${process.env.OUT || __dirname + "/out"}/new-user-${phone ? "phone" : "desk"}-`;

// As the bridges answer, 2027-01-02.
const FLOWS = {
    telegram: [
        ["phone", "Phone Number", "Login using your Telegram phone number"],
        ["qr", "QR Code", "Login by scanning a QR code from your phone"],
        ["bot", "Bot token", "Log in as a bot using the bot token provided by BotFather"],
        ["manual", "Manual", "Log in using existing session credentials (advanced, do not use)"],
    ],
    whatsapp: [
        ["qr", "QR", "Scan a QR code to pair the bridge to your WhatsApp account"],
        [
            "phone",
            "Pairing code",
            "Input your phone number to get a pairing code, to pair the bridge to your WhatsApp account",
        ],
    ],
    instagram: [
        ["android", "Native Android", "Log in with your username and password using the Instagram Android API"],
        ["instagram", "Cookies", "Login using cookies from instagram.com"],
        ["instagram-password", "Native Web", "Log in with your username and password using the Instagram web API"],
    ],
    messenger: [
        ["facebook", "facebook.com", "Login using cookies from facebook.com"],
        ["messenger", "messenger.com", "Login using cookies from messenger.com"],
        ["messenger-lite", "Messenger iOS", "Login with username/password using Messenger iOS API"],
        ["messenger-lite-android", "Messenger Android", "Login with username/password using Messenger Android API"],
    ],
    signal: [["qr", "QR", "Scan a QR code to pair the bridge to your Signal app"]],
};
const connected = {};

function answer(bridge, path) {
    if (path.includes("whoami")) return { logins: connected[bridge] ? [{ id: "1", name: "+49 151 1234567" }] : [] };
    if (path.includes("/login/flows"))
        return { flows: FLOWS[bridge].map(([id, name, description]) => ({ id, name, description })) };
    const step = { login_id: "l1", step_id: "s1" };
    if (path.includes("/login/start/qr"))
        return {
            ...step,
            type: "display_and_wait",
            instructions: "Scan the QR code with the app on your phone",
            display_and_wait: { type: "qr", data: "https://example.org/pair/0123456789abcdef0123456789" },
        };
    if (path.includes("/login/start/"))
        return {
            ...step,
            type: "user_input",
            user_input: {
                fields: path.includes("phone")
                    ? [
                          {
                              type: "phone_number",
                              id: "phone",
                              name: "Phone number",
                              description: "With the country code",
                          },
                      ]
                    : [
                          { type: "username", id: "username", name: "Username" },
                          { type: "password", id: "password", name: "Password" },
                      ],
            },
        };
    if (path.includes("/login/step/")) {
        connected[bridge] = true;
        return { ...step, type: "complete", complete: { user_login_id: "1" } };
    }
    return {};
}

(async () => {
    const registration = ["register_new_matrix_user", "-u", user, "-p", P, "--no-admin", "-c", "/data/homeserver.yaml"];
    cp.execFileSync("docker", ["exec", "tabtest-hs", ...registration, "http://localhost:8008"]);
    cp.execSync(`rm -f ${out}*.png`);
    const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--headless=new"] });
    const c = await b.newContext(
        phone
            ? { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true }
            : { viewport: { width: 1280, height: 800 } },
    );
    for (const permission of ["local-network-access", "loopback-network", "notifications"])
        await c.grantPermissions([permission]).catch(() => {});
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log("PE", e.message.slice(0, 250)));
    const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
    };
    await p.route(/_synapse\/client\/telemat\//, async (route) => {
        const url = new URL(route.request().url());
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, headers });
        const json = (body) =>
            route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });
        if (url.pathname.endsWith("/bridges"))
            return json({
                bridges: Object.keys(FLOWS),
                server: { owner: "Vera Example", privacy: "https://example.org/privacy" },
            });
        if (url.pathname.endsWith("/own_bridges")) return json({ bridges: [], networks: ["telegram"] });
        if (!url.pathname.endsWith("/bridge")) return route.fulfill({ status: 404, headers });
        const path = url.searchParams.get("path");
        // The phone takes its time to scan.
        if (path.includes("display_and_wait")) await new Promise((resolve) => setTimeout(resolve, 6000));
        return json(answer(url.searchParams.get("bridge"), path));
    });
    let i = 0;
    const step = async (name, run) => {
        try {
            await run();
        } catch (e) {
            console.log("FAILED", name, e.message.split("\n").slice(0, 2).join(" | ").slice(0, 300));
        }
        await p.waitForTimeout(900);
        await p.screenshot({ path: `${out}${String(i++).padStart(2, "0")}-${name.replace(/\W+/g, "_")}.png` });
    };
    const button = (name) => p.getByRole("button", { name }).first();
    const t = { timeout: 5000 };

    await step("sign in", async () => {
        await p.goto(U + "#/login");
        await p.waitForSelector("#mx_LoginForm_username", { timeout: 60000 });
        await p.fill("#mx_LoginForm_username", user);
        await p.fill("#mx_LoginForm_password", P);
        await p.keyboard.press("Enter");
        await p.waitForFunction(() => window.mxMatrixClientPeg?.get()?.isInitialSyncComplete(), null, {
            timeout: 90000,
        });
        await p.waitForTimeout(5000);
    });
    // Shown at once, with nothing over it.
    await step("connect", () => button("WhatsApp").click(t));
    await step("who can read", () => p.getByText("Vera Example could read them").waitFor(t));
    await step("scan", async () => {
        // On a phone the messenger is most likely on it too: scanning is for another one.
        if (phone) await button("Other ways").click(t);
        await button(/scan a code/i).click(t);
    });
    await step("connected", () => p.getByText("WhatsApp is connected.").waitFor({ timeout: 10000 }));
    await step("done", () => button("Done").click(t));
    // One the user can have on their own phone, which comes first then; the server is the other choice.
    await step("on my phone", () => button("Telegram").click(t));
    await step("nobody can read", () => p.getByText("Nobody else can read your messages").waitFor(t));
    await step("on the server instead", () => button(/on the server instead/i).click(t));
    await step("on the server", () => p.getByText("Vera Example could read them").waitFor(t));
    await step("not now", () => button("Cancel").click(t));
    await step("instagram", () => button("Instagram").click(t));
    await step("other ways", () => button("Other ways").click(t));
    await step("password", () => button(/^username and password/i).click(t));
    await step("cancelled", () => button("Cancel").click(t));
    await step("settings", async () => {
        await p.evaluate(() =>
            mxDispatcher.dispatch({ action: "view_user_settings", initialTabId: "USER_TELEMAT_ACCOUNTS_TAB" }),
        );
        await p.getByText("FB Messenger").last().waitFor(t);
    });
    await b.close();
})();
