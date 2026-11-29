/** Profile previews for found accounts, added 2026 by realfulvio. See ../NOTICE.
 *
 * The username check already downloads the profile page to detect the account, so the
 * preview reuses that body: no extra request is made. Only the public metadata that the
 * site itself publishes for link previews (Open Graph / Twitter cards, <title>) is read.
 */

export interface ProfilePreview {
	title: string | null;
	description: string | null;
	/** Absolute https URL of the picture the site shows in link previews. */
	image: string | null;
}

const MAX_SCAN = 256 * 1024;
const LIMITS = { title: 160, description: 400, image: 1000 };

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	'#39': "'"
};

export function decodeEntities(value: string): string {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (match, code: string) => {
		const lower = code.toLowerCase();
		if (lower in ENTITIES) return ENTITIES[lower];
		const point = lower.startsWith('#x')
			? parseInt(lower.slice(2), 16)
			: lower.startsWith('#')
				? parseInt(lower.slice(1), 10)
				: NaN;
		return Number.isInteger(point) && point > 0 && point <= 0x10ffff
			? String.fromCodePoint(point)
			: match;
	});
}

const clean = (value: string | undefined, max: number) => {
	if (!value) return null;
	const text = decodeEntities(value)
		// eslint-disable-next-line no-control-regex
		.replace(/[\u0000-\u001f\u007f]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (!text) return null;
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** Reads `<meta property|name="…" content="…">` pairs, in any attribute order. */
function readMeta(html: string): Map<string, string> {
	const meta = new Map<string, string>();
	for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
		const attrs = new Map<string, string>();
		for (const [, name, double, single, bare] of tag.matchAll(
			/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi
		))
			attrs.set(name.toLowerCase(), double ?? single ?? bare ?? '');
		const key = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
		const content = attrs.get('content');
		if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
	}
	return meta;
}

function absoluteImage(value: string | null, base: string): string | null {
	if (!value) return null;
	try {
		const url = new URL(value, base);
		if (url.protocol !== 'https:' || url.username || url.password) return null;
		const href = url.href;
		return href.length <= LIMITS.image ? href : null;
	} catch {
		return null;
	}
}

/**
 * Extracts a small preview from an HTML profile page. Returns null for non-HTML answers
 * (JSON APIs) and when the page only repeats the site's own name.
 */
export function extractPreview(
	body: string,
	headers: Headers,
	pageUrl: string,
	siteName: string
): ProfilePreview | null {
	const type = headers.get('Content-Type') ?? '';
	if (/json/i.test(type) || /^\s*[[{]/.test(body.slice(0, 64)))
		return fromJson(body, pageUrl, siteName);
	if (type && !/html/i.test(type)) return null;
	const html = body.slice(0, MAX_SCAN);
	if (!/<(meta|title)\b/i.test(html)) return null;
	const meta = readMeta(html);
	const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
	const site = siteName.trim().toLowerCase();
	const notGeneric = (value: string | null) =>
		value && value.toLowerCase() !== site ? value : null;

	const title = notGeneric(
		clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, LIMITS.title)
	);
	const description = notGeneric(
		clean(
			meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'),
			LIMITS.description
		)
	);
	const image = absoluteImage(
		clean(
			meta.get('og:image:secure_url') ??
				meta.get('og:image') ??
				meta.get('twitter:image') ??
				meta.get('twitter:image:src'),
			LIMITS.image
		),
		pageUrl
	);
	if (!title && !description && !image) return null;
	return { title, description, image };
}

const JSON_KEYS = {
	title: ['display_name', 'displayName', 'full_name', 'fullName', 'name', 'nickname', 'title'],
	description: ['bio', 'description', 'about', 'summary', 'headline', 'tagline'],
	image: [
		'avatar_url',
		'avatarUrl',
		'avatar',
		'profile_image_url_https',
		'profile_image_url',
		'profile_pic_url',
		'picture',
		'image',
		'icon_img',
		'photo'
	]
};

/** Breadth-first search of the first string under one of the keys, at most three levels deep. */
function findString(root: unknown, keys: string[]): string | undefined {
	let level: unknown[] = [root];
	for (let depth = 0; depth < 3 && level.length; depth++) {
		const next: unknown[] = [];
		for (const node of level) {
			if (!node || typeof node !== 'object') continue;
			const record = node as Record<string, unknown>;
			for (const key of keys)
				if (typeof record[key] === 'string' && record[key]) return record[key];
			for (const value of Object.values(record).slice(0, 50))
				if (value && typeof value === 'object') next.push(value);
		}
		level = next.slice(0, 200);
	}
	return undefined;
}

/** Profile APIs (GitHub, GitLab, Reddit...) answer in JSON with name, bio and avatar fields. */
function fromJson(body: string, pageUrl: string, siteName: string): ProfilePreview | null {
	let data: unknown;
	try {
		data = JSON.parse(body.slice(0, MAX_SCAN));
	} catch {
		return null;
	}
	const site = siteName.trim().toLowerCase();
	const notGeneric = (value: string | null) =>
		value && value.toLowerCase() !== site ? value : null;
	const title = notGeneric(clean(findString(data, JSON_KEYS.title), LIMITS.title));
	const description = notGeneric(
		clean(findString(data, JSON_KEYS.description), LIMITS.description)
	);
	const image = absoluteImage(clean(findString(data, JSON_KEYS.image), LIMITS.image), pageUrl);
	if (!title && !description && !image) return null;
	return { title, description, image };
}
