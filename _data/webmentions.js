import EleventyFetch from "@11ty/eleventy-fetch";
import site from "./site.js";

// Bridgy sends some Bluesky mentions without an author. The account's DID is
// still in the URL, so the name and avatar can be looked up from the public API.
async function addBlueskyAuthor(entry) {
    if (entry.author?.name) return entry;
    const did = `${entry.url} ${entry["wm-source"]}`.match(/did:plc:[a-z0-9]+/)?.[0];
    if (!did) return entry;
    try {
        const profile = await EleventyFetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${did}`, {
            duration: "1d",
            type: "json",
        });
        return { ...entry, author: { name: profile.displayName || profile.handle, photo: profile.avatar } };
    } catch {
        return entry; // deleted or suspended account
    }
}

export default async function() {
    const token = process.env.WEBMENTION_IO_TOKEN;
    if (!token) {
        console.log("No WEBMENTION_IO_TOKEN configured, skipping webmentions fetch");
        return { children: [] };
    }

    const query = new URLSearchParams({ token, domain: site.domain, "per-page": 1000, "sort-dir": "up" });
    try {
        const { children } = await EleventyFetch(`https://webmention.io/api/mentions.jf2?${query}`, {
            duration: "1h",
            type: "json",
        });
        return { children: await Promise.all(children.map(addBlueskyAuthor)) };
    } catch (error) {
        // The request URL contains the token and ends up in error messages.
        console.error("Failed to fetch webmentions:", error.message.replaceAll(token, "[token]"));
        return { children: [] };
    }
};
