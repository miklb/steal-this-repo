import { DateTime } from "luxon";
import { groupMentions, pathKey } from "../public/assets/js/webmention-model.js";

export default function(eleventyConfig) {
	eleventyConfig.addFilter("readableDate", (dateObj, format = "dd LLLL yyyy", zone = "utc") => {
        return DateTime.fromJSDate(dateObj, { zone }).toFormat(format);
    });

    // Includes the time: Bridgy uses dt-published as the Bluesky post's own date
    eleventyConfig.addFilter("htmlDateString", (dateObj) => {
        return DateTime.fromJSDate(dateObj, { zone: "utc" }).toISO({ suppressMilliseconds: true });
    });

	// Get the first `n` elements of a collection.
	eleventyConfig.addFilter("head", (array, n) => {
		if(!Array.isArray(array) || array.length === 0) {
			return [];
		}
		if( n < 0 ) {
			return array.slice(n);
		}

		return array.slice(0, n);
	});

	// Return the smallest number argument
	eleventyConfig.addFilter("min", (...numbers) => {
		return Math.min.apply(null, numbers);
	});

	// Return the keys used in an object
	eleventyConfig.addFilter("getKeys", target => {
		return Object.keys(target);
	});

	eleventyConfig.addFilter("filterTagList", function filterTagList(tags) {
		return (tags || []).filter(tag => ["all", "posts"].indexOf(tag) === -1);
	});

	// All webmentions for one page, grouped into likes, reposts, replies and mentions
	eleventyConfig.addFilter("webmentionsFor", (entries, url) => {
		return groupMentions((entries || []).filter(entry => pathKey(entry["wm-target"]) === pathKey(url)));
	});

};
