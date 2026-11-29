// Added 2026 by realfulvio: pasted profile URLs and username variants.

/** Path segments that come before the handle on common profile URLs (`/user/<name>`, `/in/<name>`). */
const PREFIXES = new Set([
	'u',
	'user',
	'users',
	'profile',
	'profiles',
	'people',
	'member',
	'members',
	'in',
	'c',
	'channel',
	'add',
	'utente',
	'wiki'
]);

/** Hosts where the handle is the subdomain, such as `name.tumblr.com`. */
const SUBDOMAIN_HOSTS = [
	'tumblr.com',
	'github.io',
	'substack.com',
	'blogspot.com',
	'wordpress.com',
	'bsky.social',
	'itch.io',
	'carrd.co',
	'neocities.org',
	'altervista.org'
];

const RESERVED_SUBDOMAINS = new Set(['www', 'm', 'mobile', 'api', 'app', 'en', 'it']);

/**
 * Turns what the user pasted into a handle: drops a leading @ and, for a profile URL
 * (`https://x.com/name`, `instagram.com/name/`, `tiktok.com/@name`, `reddit.com/user/name`,
 * `name.tumblr.com`), keeps only the handle. Anything else is returned trimmed.
 * @param {string} input
 * @returns {{ value: string, fromUrl: boolean }}
 */
export function extractUsername(input) {
	const text = input.trim();
	const looksLikeUrl =
		/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(www\.)?[\w-]+(\.[\w-]+)+\/\S*/i.test(text);
	if (!looksLikeUrl) return { value: text.replace(/^@/, ''), fromUrl: false };

	let url;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
	} catch {
		return { value: text.replace(/^@/, ''), fromUrl: false };
	}
	const host = url.hostname.toLowerCase().replace(/^www\./, '');
	const sub = SUBDOMAIN_HOSTS.find((suffix) => host.endsWith(`.${suffix}`));
	if (sub) {
		const name =
			host
				.slice(0, -sub.length - 1)
				.split('.')
				.pop() ?? '';
		if (name && !RESERVED_SUBDOMAINS.has(name)) return { value: name, fromUrl: true };
	}

	const segments = url.pathname
		.split('/')
		.map((segment) => {
			try {
				return decodeURIComponent(segment);
			} catch {
				return segment;
			}
		})
		.filter(Boolean);
	let index = 0;
	while (index < segments.length - 1 && PREFIXES.has(segments[index].toLowerCase())) index++;
	let handle = segments[index] ?? '';
	// Wiki user pages: /wiki/Utente:Name or /wiki/User:Name.
	handle = handle.replace(/^(utente|user|utilisateur|benutzer):/i, '');
	handle = handle.replace(/^[@~]/, '');
	return { value: handle, fromUrl: Boolean(handle) };
}

const SEPARATORS = ['', '_', '-', '.'];
export const VARIANT_MARKER = '{?}';

/**
 * Expands every `{?}` in a username into the usual separators (none, `_`, `-`, `.`), as
 * in `mario{?}rossi` → mariorossi, mario_rossi, mario-rossi, mario.rossi.
 * At most 16 variants are returned.
 * @param {string} input
 * @returns {string[]}
 */
export function expandVariants(input) {
	if (!input.includes(VARIANT_MARKER)) return [input];
	/** @type {string[]} */
	let variants = [''];
	const parts = input.split(VARIANT_MARKER);
	parts.forEach((part, i) => {
		const next = [];
		for (const prefix of variants) {
			if (i === 0) next.push(part);
			else for (const sep of SEPARATORS) next.push(prefix + sep + part);
		}
		variants = next.slice(0, 16);
	});
	return [...new Set(variants)];
}
