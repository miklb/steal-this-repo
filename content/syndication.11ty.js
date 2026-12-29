// Writes /syndication.json for .github/workflows/syndicate.yml. The commit says
// which version of the site is live, and the posts say where each file ended up.
import { execFileSync } from "node:child_process";

function currentCommit() {
  if (process.env.COMMIT_REF) return process.env.COMMIT_REF; // set by Netlify
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null; // not a git checkout
  }
}

export default class {
  data() {
    return { permalink: "/syndication.json", eleventyExcludeFromCollections: true };
  }

  render({ collections }) {
    const posts = {};
    for (const { inputPath, url, date, data } of collections.all) {
      if (url && data.syndicateTo.length) {
        posts[inputPath.replace(/^\.\//, "")] = { url, date, targets: data.syndicateTo };
      }
    }
    return JSON.stringify({ commit: currentCommit(), posts }, null, 2);
  }
}
