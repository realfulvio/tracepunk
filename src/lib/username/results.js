import { t } from '$lib/i18n/i18n.svelte.js';

/** Result statuses returned by /api/username/check, in display order. */
export const STATUSES = ['found', 'unknown', 'not_found', 'error'].map((id) => ({
	id,
	get label() {
		return t(`username.status.${id}`);
	}
}));

/** WhatsMyName categories with a translated label (`username.category.<id>`). */
const CATEGORIES = [
	'archived',
	'art',
	'blog',
	'business',
	'coding',
	'dating',
	'finance',
	'gaming',
	'health',
	'hobby',
	'images',
	'music',
	'news',
	'political',
	'shopping',
	'social',
	'tech',
	'video',
	'italy',
	'misc'
];

export const NSFW_CATEGORY = 'xx NSFW xx';

/**
 * Display label for a WhatsMyName category.
 * @param {string} category
 */
export function categoryLabel(category) {
	if (category === NSFW_CATEGORY) return 'NSFW';
	if (CATEGORIES.includes(category)) return t(`username.category.${category}`);
	return category.charAt(0).toUpperCase() + category.slice(1);
}

/**
 * Counts results per status.
 * @param {{ status: string }[]} results
 * @returns {Record<string, number>}
 */
export function summarize(results) {
	/** @type {Record<string, number>} */
	const counts = Object.fromEntries(STATUSES.map((s) => [s.id, 0]));
	for (const result of results) counts[result.status] = (counts[result.status] ?? 0) + 1;
	return counts;
}

/**
 * Groups results by category, keeping only the given statuses.
 * Categories are sorted by name (NSFW last); sites inside a category by name.
 * @template {{ status: string, category: string, name: string }} R
 * @param {R[]} results
 * @param {string[]} statuses
 * @returns {{ category: string, label: string, results: R[] }[]}
 */
export function groupByCategory(results, statuses) {
	/** @type {Map<string, R[]>} */
	const groups = new Map();
	for (const result of results) {
		if (!statuses.includes(result.status)) continue;
		const list = groups.get(result.category) ?? [];
		list.push(result);
		groups.set(result.category, list);
	}
	return [...groups.entries()]
		.sort(([a], [b]) => {
			if (a === NSFW_CATEGORY) return 1;
			if (b === NSFW_CATEGORY) return -1;
			return a.localeCompare(b);
		})
		.map(([category, list]) => ({
			category,
			label: categoryLabel(category),
			results: list.toSorted((a, b) => a.name.localeCompare(b.name))
		}));
}

/**
 * Profile URLs of the found accounts, one per line, for copying.
 * @param {{ status: string, url: string | null }[]} results
 */
export function foundUrls(results) {
	return results
		.filter((r) => r.status === 'found' && r.url)
		.map((r) => r.url)
		.join('\n');
}

/**
 * Well-known platforms shown first when results are sorted by relevance: an account on
 * one of these is usually the most useful lead. Matched against the start of the site name.
 */
const MAJOR_PLATFORMS = [
	'instagram',
	'x (twitter)',
	'twitter',
	'facebook',
	'tiktok',
	'youtube',
	'reddit',
	'github',
	'linkedin',
	'twitch',
	'telegram',
	'pinterest',
	'snapchat',
	'threads',
	'bluesky',
	'mastodon',
	'steam',
	'discord',
	'spotify',
	'soundcloud',
	'medium',
	'tumblr',
	'gitlab',
	'patreon',
	'vimeo',
	'flickr',
	'wikipedia',
	'kick',
	'roblox',
	'xbox',
	'chess.com',
	'keybase',
	'linktree',
	'about.me'
];

/** @param {string} name */
export function platformRank(name) {
	const lower = name.toLowerCase();
	const index = MAJOR_PLATFORMS.findIndex((p) => lower === p || lower.startsWith(`${p} `));
	return index === -1 ? MAJOR_PLATFORMS.length : index;
}

/**
 * Orders results for the "relevance" view: well-known platforms first, then results with
 * a profile preview, then reliable sites before bot-protected ones, then by name.
 * @template {{ name: string, unreliable?: boolean, preview?: unknown }} R
 * @param {R[]} results
 * @returns {R[]}
 */
export function sortByRelevance(results) {
	return results.toSorted(
		(a, b) =>
			platformRank(a.name) - platformRank(b.name) ||
			Number(!a.preview) - Number(!b.preview) ||
			Number(!!a.unreliable) - Number(!!b.unreliable) ||
			a.name.localeCompare(b.name)
	);
}

/**
 * Categories present in a site list, with labels and counts, NSFW last.
 * @param {{ category: string }[]} sites
 * @returns {{ id: string, label: string, count: number }[]}
 */
export function siteCategories(sites) {
	/** @type {Map<string, number>} */
	const counts = new Map();
	for (const site of sites) counts.set(site.category, (counts.get(site.category) ?? 0) + 1);
	return [...counts.entries()]
		.map(([id, count]) => ({ id, label: categoryLabel(id), count }))
		.sort((a, b) =>
			a.id === NSFW_CATEGORY ? 1 : b.id === NSFW_CATEGORY ? -1 : a.label.localeCompare(b.label)
		);
}

/**
 * Elapsed time as m:ss.
 * @param {number} ms
 */
export function formatElapsed(ms) {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
