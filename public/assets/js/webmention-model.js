// Turns webmention.io entries into what the page displays. Shared by the build
// (_config/filters.js) and the browser (webmentions.js) so both agree.

const KINDS = {
  "like-of": "likes",
  "repost-of": "reposts",
  "in-reply-to": "replies",
  "mention-of": "mentions",
};

// /notes/a, /notes/a/, /notes/a.html and /notes/a/index.html are the same post.
export function pathKey(url) {
  try {
    const { pathname } = new URL(url, "https://example.com");
    return pathname
      .replace(/\/index\.html?$/, "/")
      .replace(/\.html?$/, "")
      .replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

// Mentions come from strangers: only http(s) links and images reach the page.
const httpUrl = (url) => (/^https?:\/\//i.test(url || "") ? url : "");

function sourceName(entry) {
  const from = `${entry.url} ${entry["wm-source"]}`;
  if (/bsky\.app|bsky\.brid\.gy|\/bluesky\//.test(from)) return "Someone on Bluesky";
  if (/mastodon|fed\.brid\.gy|ap\.brid\.gy/.test(from)) return "Someone on the Fediverse";
  return "Anonymous";
}

// Bridgy and Bridgy Fed each report the same Bluesky reply, one linking to the
// author's handle and the other to their DID. The post ID is what they share.
const blueskyPostId = (url) => url?.match(/bsky\.app\/profile\/[^/]+\/post\/(\w+)$/)?.[1];

export function groupMentions(entries = []) {
  const seen = new Set();
  const groups = { likes: [], reposts: [], replies: [], mentions: [], total: 0 };
  for (const entry of entries) {
    const kind = KINDS[entry["wm-property"]];
    if (!kind) continue;
    const postId = kind === "replies" || kind === "mentions" ? blueskyPostId(entry.url) : null;
    if (postId && seen.has(postId)) continue;
    seen.add(postId);
    const date = new Date(entry.published || entry["wm-received"]);
    groups[kind].push({
      id: String(entry["wm-id"]),
      url: httpUrl(entry.url) || httpUrl(entry["wm-source"]),
      name: entry.author?.name || sourceName(entry),
      photo: httpUrl(entry.author?.photo),
      date: Number.isNaN(date.valueOf()) ? null : date,
      text: entry.content?.text || "",
    });
    groups.total++;
  }
  return groups;
}
