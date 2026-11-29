// Added 2026 by realfulvio: handles mentioned in the bios of found profiles.
import { extractUsername } from './input.js';

const HANDLE_RE = /^[A-Za-z0-9._-]{2,64}$/;
const MENTION_RE = /(?:^|[^\w.@/])@([A-Za-z0-9._-]{2,64})/g;
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
/** E-mail domains and words that often follow an @ but are not handles. */
const IGNORED = new Set(['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com']);

/**
 * Other handles mentioned in the previews of found profiles (`@name` or profile links in
 * the bio). These are leads to check by hand, never proof that the accounts are linked.
 * @param {{ status: string, name: string, preview?: { title: string | null, description: string | null } | null }[]} results
 * @param {string} username the scanned handle, left out of the leads
 * @returns {{ handle: string, sites: string[] }[]}
 */
export function findLeads(results, username) {
	/** @type {Map<string, { handle: string, sites: Set<string> }>} */
	const leads = new Map();
	const self = username.toLowerCase();
	const add = (/** @type {string} */ handle, /** @type {string} */ site) => {
		const clean = handle.replace(/[._-]+$/, '');
		const key = clean.toLowerCase();
		if (!HANDLE_RE.test(clean) || key === self || IGNORED.has(key)) return;
		const lead = leads.get(key) ?? { handle: clean, sites: new Set() };
		lead.sites.add(site);
		leads.set(key, lead);
	};

	for (const result of results) {
		if (result.status !== 'found' || !result.preview) continue;
		const text = [result.preview.title, result.preview.description].filter(Boolean).join(' ');
		for (const match of text.matchAll(MENTION_RE)) add(match[1], result.name);
		for (const [url] of text.matchAll(URL_RE)) {
			const { value, fromUrl } = extractUsername(url);
			if (fromUrl) add(value, result.name);
		}
	}

	return [...leads.values()]
		.map(({ handle, sites }) => ({ handle, sites: [...sites].sort() }))
		.sort((a, b) => b.sites.length - a.sites.length || a.handle.localeCompare(b.handle))
		.slice(0, 20);
}
