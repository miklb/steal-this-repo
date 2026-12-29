// Nunjucks reads the hyphens in Micropub's `mp-syndicate-to` as subtraction.
// Both of these may be a single value or a list in front matter.
const list = (value) => [value ?? []].flat();

export default {
  eleventyComputed: {
    syndicateTo: (data) => list(data["mp-syndicate-to"]),
    syndicatedAt: (data) => list(data.syndication),
  },
};
