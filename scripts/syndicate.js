#!/usr/bin/env node
// Sends new posts to Bluesky and the Fediverse through Bridgy, then saves the
// address of each copy in the post's front matter. Run by
// .github/workflows/syndicate.yml after a push.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const { SITE_URL, COMMIT_SHA, BEFORE_SHA } = process.env;

// Editing an old post that was never syndicated should not announce it as new.
const MAX_AGE_DAYS = 30;
const DEPLOY_TIMEOUT_MINUTES = 10;
const RETRY_DELAYS_SECONDS = [15, 30, 60];

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const succeeds = (action) => { try { action(); return true; } catch { return false; } };
const isSha = (value) => /^[0-9a-f]{40}$/.test(value || "");
const frontMatter = (file) => readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?\r?\n)---/)?.[1] ?? "";

// Posts in this push that ask to be syndicated and haven't been yet.
function postsToSend() {
  const options = ["--name-only", "--diff-filter=AM", "-z"];
  // A new branch has no "before" commit, and a force push may have discarded it.
  const hasBefore = isSha(BEFORE_SHA) && succeeds(() => git("cat-file", "-e", `${BEFORE_SHA}^{commit}`));
  const changed = hasBefore
    ? git("diff", ...options, BEFORE_SHA, COMMIT_SHA, "--", "content")
    : git("show", "-m", "--first-parent", "--format=", ...options, COMMIT_SHA, "--", "content");

  return changed.split("\0").map((file) => file.trim()).filter((file) => {
    if (!file.endsWith(".md")) return false;
    const data = frontMatter(file);
    return /^mp-syndicate-to:/m.test(data) && !/^syndication:/m.test(data);
  });
}

// Bridgy reads the live page, and an edited post keeps serving its old version
// until the deploy finishes. Wait for this commit, or a later one, to be live.
async function waitForDeploy(site) {
  const isLive = (commit) => commit === COMMIT_SHA || (isSha(commit) && succeeds(() => {
    git("fetch", "--quiet", "origin", commit);
    git("merge-base", "--is-ancestor", COMMIT_SHA, commit);
  }));

  const deadline = Date.now() + DEPLOY_TIMEOUT_MINUTES * 60_000;
  while (true) {
    let status;
    try {
      const response = await fetch(`${site}/syndication.json?${Date.now()}`);
      if (response.ok) {
        const { commit, posts } = await response.json();
        if (isLive(commit)) return posts;
        status = `the live site is at ${commit}`;
      } else {
        status = `/syndication.json returned ${response.status}`;
      }
    } catch (error) {
      status = error.message;
    }
    if (Date.now() > deadline) {
      throw new Error(`${COMMIT_SHA} was not live after ${DEPLOY_TIMEOUT_MINUTES} minutes: ${status}`);
    }
    console.log(`Waiting for the deploy (${status})`);
    await sleep(10_000);
  }
}

function endpointFor(target) {
  if (target.startsWith("https://fed.brid.gy")) return "https://fed.brid.gy/webmention";
  if (target.startsWith("https://brid.gy/publish/")) return "https://brid.gy/publish/webmention";
  throw new Error(`unknown syndication target ${target}`);
}

// Returns the address of the copy, or null: Bridgy Fed doesn't report one.
async function send(source, target) {
  const endpoint = endpointFor(target);
  for (let attempt = 0; ; attempt++) {
    let problem;
    let retry = true;
    try {
      const response = await fetch(endpoint, { method: "POST", body: new URLSearchParams({ source, target }) });
      const body = await response.text();
      if (response.ok) {
        const copy = target.includes("/publish/") ? response.headers.get("location") : null;
        console.log(`  Sent to ${target}${copy ? `: ${copy}` : ""}`);
        return copy;
      }
      if (/already published/i.test(body)) {
        console.log(`  Already published to ${target}`);
        return null;
      }
      problem = `${response.status} ${body.slice(0, 300)}`;
      // Bridgy can briefly fail to see a page that just went live. Other 4xx errors won't fix themselves.
      retry = response.status >= 500 || response.status === 429 || /could not fetch source url/i.test(body);
    } catch (error) {
      problem = error.message;
    }
    const delay = RETRY_DELAYS_SECONDS[attempt];
    if (!retry || !delay) throw new Error(problem);
    console.log(`  ${problem}\n  Trying again in ${delay}s`);
    await sleep(delay * 1000);
  }
}

// Adds lines instead of rewriting the YAML, so the rest of the file stays as written.
function saveSyndication(file, urls) {
  const lines = urls.map((url) => `  - ${JSON.stringify(url)}\n`).join("");
  const text = readFileSync(file, "utf8");
  writeFileSync(file, text.replace(/^(---\r?\n[\s\S]*?\r?\n)(?=---)/, (head) => `${head}syndication:\n${lines}`));
}

function fail(message, file) {
  console.log(`::error${file ? ` file=${file}` : ""}::${message.replace(/\s+/g, " ")}`);
  process.exitCode = 1;
}

async function main() {
  if (!URL.canParse(SITE_URL)) throw new Error(`SITE_URL must be a full address like https://example.com, not "${SITE_URL}"`);
  const site = new URL(SITE_URL).origin;

  const files = postsToSend();
  if (!files.length) return console.log("No new posts to syndicate.");

  const live = await waitForDeploy(site);
  for (const file of files) {
    const post = live[file];
    if (!post) {
      fail("Asks to be syndicated, but isn't on the live site.", file);
      continue;
    }
    const source = site + post.url;
    const ageDays = Math.floor((Date.now() - new Date(post.date)) / 86_400_000);
    if (ageDays > MAX_AGE_DAYS) {
      console.log(`Skipping ${source}: ${ageDays} days old`);
      continue;
    }

    console.log(source);
    const copies = [];
    for (const target of post.targets) {
      try {
        const copy = await send(source, target);
        if (copy) copies.push(copy);
      } catch (error) {
        fail(`Could not syndicate to ${target}: ${error.message}`, file);
      }
    }
    if (copies.length) saveSyndication(file, copies);
  }
}

main().catch((error) => fail(error.message));
