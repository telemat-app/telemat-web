/*
Copyright 2027 Vsevolod Hulchuk.
SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/
/**
 * What a link in a message leads to, on the services people share things from: a card says it, and shows the thing in
 * the chat once asked to. Nothing goes to the service before that, and it's the person's own browser that's signed in
 * there or not: neither Telemat nor its server gets access. Telemat for Android has the same (LinkedThings.kt).
 */
export interface LinkedThing {
    service: string;
    /** E.g. "Folder on Google Drive". */
    title: string;
    url: string;
    /** The page that shows it inside another one. */
    embed?: string;
    /** Its height for its width, or in pixels from 10 on. */
    shape: number;
    /** Whether it may ask to sign in, which browsers mostly don't do inside another page. */
    signIn?: string;
    /** What GitHub has of it, for those without a page to show. */
    github?: string;
}

const GOOGLE = "https://accounts.google.com/";
const GOOGLE_DOCS: Record<string, string> = {
    document: "Document on Google Docs",
    spreadsheets: "Sheet on Google Sheets",
    presentation: "Slides on Google Slides",
    forms: "Form on Google Forms",
};

const id = (value: string | undefined | null): string | undefined =>
    value && /^[\w-]{6,}$/.test(value) ? value : undefined;

function google(url: URL, path: string[]): Omit<LinkedThing, "url" | "service"> | undefined {
    // "/drive/u/0/folders/…", for the second of several accounts, and the like.
    const account = path.indexOf("u");
    if (account >= 0) path.splice(account, 2);
    if (url.hostname === "drive.google.com") {
        const folder = path[0] === "drive" && path[1] === "folders" ? id(path[2]) : undefined;
        if (folder)
            return {
                title: "Folder on Google Drive",
                embed: `https://drive.google.com/embeddedfolderview?id=${folder}#list`,
                shape: 320,
                signIn: GOOGLE,
            };
        const file = path[0] === "file" && path[1] === "d" ? id(path[2]) : path[0] === "open" ? id(url.searchParams.get("id")) : undefined; // prettier-ignore
        if (file)
            return {
                title: "File on Google Drive",
                embed: `https://drive.google.com/file/d/${file}/preview`,
                shape: 0.75,
                signIn: GOOGLE,
            };
        return undefined;
    }
    const title = GOOGLE_DOCS[path[0]];
    if (!title || path[1] !== "d") return undefined;
    // Forms have their own address when they're published: /forms/d/e/….
    if (path[0] === "forms") {
        const form = path[2] === "e" ? id(path[3]) : undefined;
        return form
            ? { title, embed: `https://docs.google.com/forms/d/e/${form}/viewform?embedded=true`, shape: 480 }
            : undefined;
    }
    const doc = id(path[2]);
    return doc
        ? {
              title,
              embed: `https://docs.google.com/${path[0]}/d/${doc}/preview`,
              shape: path[0] === "presentation" ? 0.62 : 420,
              signIn: GOOGLE,
          }
        : undefined;
}

function youtube(url: URL, path: string[]): Omit<LinkedThing, "url" | "service"> | undefined {
    const video = url.hostname === "youtu.be" ? path[0] : path[0] === "watch" ? url.searchParams.get("v") : ["shorts", "live", "embed"].includes(path[0]) ? path[1] : undefined; // prettier-ignore
    if (!id(video)) return undefined;
    const start = parseInt(url.searchParams.get("t") ?? url.searchParams.get("start") ?? "", 10);
    return {
        title: path[0] === "shorts" ? "Short on YouTube" : "Video on YouTube",
        embed: `https://www.youtube-nocookie.com/embed/${video}${start > 0 ? `?start=${start}` : ""}`,
        shape: path[0] === "shorts" ? 1.6 : 9 / 16,
    };
}

const SPOTIFY: Record<string, string> = {
    track: "Song",
    album: "Album",
    playlist: "Playlist",
    episode: "Episode",
    show: "Podcast",
    artist: "Artist",
};

const GITHUB_KINDS: Record<string, string> = { issues: "Issue", pull: "Pull request" };

/** What a link leads to; undefined for any other link. */
export function linkedThing(link: string): LinkedThing | undefined {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return undefined;
    }
    if (url.protocol !== "https:") return undefined;
    const host = url.hostname.replace(/^(www|m)\./, "");
    const path = url.pathname.split("/").filter(Boolean);
    const at = (service: string, thing: Omit<LinkedThing, "url" | "service"> | undefined): LinkedThing | undefined =>
        thing && { service, url: link, ...thing };
    switch (host) {
        case "drive.google.com":
        case "docs.google.com":
            return at("google", google(url, path));
        case "youtube.com":
        case "youtu.be":
            return at("youtube", youtube(url, path));
        case "vimeo.com":
            return /^\d+$/.test(path[0] ?? "")
                ? at("vimeo", {
                      title: "Video on Vimeo",
                      embed: `https://player.vimeo.com/video/${path[0]}`,
                      shape: 9 / 16,
                  })
                : undefined;
        case "loom.com":
            return path[0] === "share" && id(path[1])
                ? at("loom", { title: "Video on Loom", embed: `https://www.loom.com/embed/${path[1]}`, shape: 9 / 16 })
                : undefined;
        case "open.spotify.com": {
            // "/intl-de/track/…"
            if (path[0]?.startsWith("intl-")) path.shift();
            const kind = SPOTIFY[path[0]];
            return kind && id(path[1])
                ? at("spotify", {
                      title: `${kind} on Spotify`,
                      embed: `https://open.spotify.com/embed/${path[0]}/${path[1]}`,
                      shape: path[0] === "track" || path[0] === "episode" ? 152 : 352,
                  })
                : undefined;
        }
        case "github.com": {
            const [owner, repo, kind, number] = path;
            if (!/^[\w.-]+$/.test(owner ?? "") || !/^[\w.-]+$/.test(repo ?? "")) return undefined;
            if (GITHUB_KINDS[kind] && /^\d+$/.test(number ?? ""))
                return at("github", {
                    title: `${GITHUB_KINDS[kind]} #${number} in ${owner}/${repo}`,
                    github: `repos/${owner}/${repo}/issues/${number}`,
                    shape: 0,
                });
            return path.length === 2
                ? at("github", { title: `${owner}/${repo} on GitHub`, github: `repos/${owner}/${repo}`, shape: 0 })
                : undefined;
        }
        default:
            return undefined;
    }
}

const LINK = /https:\/\/[^\s<>"'`\\]+/g;
/** More links than these are a list, not things to look at. */
const MAX_THINGS = 3;

/** What the links of a message lead to, each once. */
export function linkedThings(body: string): LinkedThing[] {
    const things = new Map<string, LinkedThing>();
    for (const [match] of body.matchAll(LINK)) {
        // What follows a link in a sentence isn't of it; a closing bracket is when it opened in it.
        const link = match
            .replace(/[.,;:!?]+$/, "")
            .replace(/\)$/, (end, _at, all: string) => (all.includes("(") ? end : ""));
        const thing = linkedThing(link);
        if (thing) things.set(thing.embed ?? thing.github ?? thing.url, thing);
    }
    return things.size > MAX_THINGS ? [] : [...things.values()];
}

export interface GithubDetails {
    title: string;
    /** E.g. "Open", "Merged". */
    state: string;
    text?: string;
}

/** What GitHub tells of an issue, a pull request or a repository to anyone. */
export async function githubDetails(path: string): Promise<GithubDetails> {
    const response = await fetch(`https://api.github.com/${path}`, { referrerPolicy: "no-referrer" });
    if (response.status === 404) throw new Error("GitHub only shows this to those who have access");
    if (!response.ok) throw new Error("GitHub doesn't answer now");
    const found = await response.json();
    if (!path.includes("/issues/")) {
        return {
            title: found.description || found.full_name,
            state: [found.language, `${Number(found.stargazers_count).toLocaleString()} stars`]
                .filter(Boolean)
                .join(" · "),
        };
    }
    const isMerged = !!found.pull_request?.merged_at;
    const state = isMerged ? "Merged" : found.draft ? "Draft" : found.state === "open" ? "Open" : "Closed";
    return {
        title: found.title,
        state: `${state} · by ${found.user?.login} · ${found.comments} comments`,
        text:
            found.body
                ?.replace(/<!--[\s\S]*?-->/g, "")
                .trim()
                .slice(0, 600) || undefined,
    };
}
