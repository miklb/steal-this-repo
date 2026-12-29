// Adds webmentions received since the last build to the ones already on the page.
// Everything is inserted as text, never as HTML: names and content come from strangers.
import { groupMentions } from "./webmention-model.js";

const PLACEHOLDER = "/assets/img/webmention.svg";

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function avatar(mention, alt) {
  return el("img", { src: mention.photo || PLACEHOLDER, alt, width: 48, height: 48, loading: "lazy" });
}

function link(mention, className, ...children) {
  const node = el("a", { className, rel: "noopener noreferrer" }, ...children);
  if (mention.url) node.href = mention.url;
  return node;
}

function face(mention) {
  const node = link(mention, "h-card u-url", avatar(mention, mention.name));
  node.dataset.wmId = mention.id;
  return node;
}

function comment(mention) {
  const meta = el("div", { className: "webmention__meta" },
    avatar(mention, ""),
    link(mention, "h-card u-url", el("strong", { className: "p-name", textContent: mention.name })));
  if (mention.date) {
    meta.append(el("time", {
      dateTime: mention.date.toISOString(),
      textContent: mention.date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }),
    }));
  }
  const node = el("article", { className: "webmention" }, meta,
    el("div", { className: "webmention__content", textContent: mention.text }));
  node.dataset.wmId = mention.id;
  return node;
}

async function refresh(container) {
  // webmention.io matches targets exactly, so ask for each form of the URL.
  const base = container.dataset.target.replace(/(\/|\.html)$/, "");
  const query = new URLSearchParams({ "per-page": 1000, "sort-dir": "up" });
  for (const target of [base, `${base}/`, `${base}.html`]) query.append("target[]", target);

  const response = await fetch(`https://webmention.io/api/mentions.jf2?${query}`);
  if (!response.ok) return;
  const { children } = await response.json();

  const shown = new Set([...container.querySelectorAll("[data-wm-id]")].map((node) => node.dataset.wmId));
  const groups = groupMentions(children.filter((entry) => !shown.has(String(entry["wm-id"]))));
  if (!groups.total) return;

  for (const group of container.querySelectorAll("[data-kind]")) {
    const { kind } = group.dataset;
    if (!groups[kind].length) continue;
    const list = group.querySelector("[data-list]");
    list.append(...groups[kind].map(kind === "likes" || kind === "reposts" ? face : comment));
    group.querySelector("[data-count]").textContent = list.children.length;
    group.hidden = false;
  }
  container.hidden = false;
}

// People change or delete their avatars; swap in the placeholder when one is gone.
function replaceBrokenAvatars(container) {
  const replace = (img) => {
    if (img.getAttribute("src") === PLACEHOLDER) return;
    img.closest("picture")?.querySelectorAll("source").forEach((source) => source.remove());
    img.src = PLACEHOLDER;
  };
  container.addEventListener("error", (event) => replace(event.target), true);
  for (const img of container.querySelectorAll("img")) {
    if (img.complete && !img.naturalWidth && img.currentSrc) replace(img);
  }
}

const container = document.querySelector(".webmentions");
if (container) {
  replaceBrokenAvatars(container);
  refresh(container).catch((error) => console.warn("Webmentions:", error));
}
