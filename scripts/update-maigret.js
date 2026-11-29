// Added 2026 by realfulvio. Builds backend/data/maigret-data.json from the Maigret catalogue
// (MIT, https://github.com/soxoj/maigret). Usage: node scripts/update-maigret.js <maigret data.json>
//
// Only a reviewed subset is kept: active, popular sites with their own detection rules (plus
// the Italian sites, including forums detected through a forum engine), without anti-bot protection, and
// never adult, dating, fetish or other sites whose mere presence reveals special-category
// data (GDPR art. 9). Sites already covered by WhatsMyName or Sherlock are dropped at runtime.
import { readFileSync, writeFileSync } from 'node:fs';

const BLOCKED_TAGS = new Set(['porn', 'erotic', 'dating', 'adult', 'nsfw', 'webcam', 'lgbt']);
const BLOCKED_WORDS =
	/porn|xxx|sex|fetish|kink|bdsm|escort|hentai|erot|nude|naked|onlyfans|fansly|chaturbate|cam4|swing|dating|incontri|lesb|gay|milf|adult|18\+|nsfw|furry|yiff/i;

export function convert(data) {
	const engines = data.engines ?? {};
	const out = {};
	for (const [name, raw] of Object.entries(data.sites ?? {})) {
		if (!raw || typeof raw !== 'object' || raw.disabled || raw.protection?.length) continue;
		const tags = new Set(raw.tags ?? []);
		// Popular sites (with a traffic rank) and Italian sites only: the full catalogue holds
		// thousands of small forums that would make every scan several minutes long.
		if (!raw.alexaRank && !tags.has('it')) continue;
		if (raw.engine && !tags.has('it')) continue;
		const site = raw.engine ? { ...(engines[raw.engine]?.site ?? {}), ...raw } : raw;
		if ([...tags].some((t) => BLOCKED_TAGS.has(t))) continue;
		if (BLOCKED_WORDS.test(`${name} ${site.urlMain ?? ''} ${site.url ?? ''}`)) continue;
		const fill = (value) =>
			typeof value === 'string'
				? value
						.replaceAll('{urlMain}', (site.urlMain ?? '').replace(/\/$/, ''))
						.replaceAll('{urlSubpath}', site.urlSubpath ?? '')
						.replaceAll('{username}', '{}')
				: undefined;
		const url = fill(site.url);
		const probe = fill(site.urlProbe);
		if (!url || !/^https:\/\//.test(url) || (probe && !/^https:\/\//.test(probe))) continue;
		const type = site.checkType;
		if (!['status_code', 'message', 'response_url'].includes(type)) continue;
		const absence = (site.absenceStrs ?? []).filter((s) => typeof s === 'string' && s);
		const presence = (site.presenseStrs ?? []).filter((s) => typeof s === 'string' && s);
		if (type === 'message' && !absence.length && !presence.length) continue;
		if (site.requestHeadOnly) continue;
		const method = (site.requestMethod ?? 'GET').toUpperCase();
		if (!['GET', 'POST'].includes(method)) continue;
		out[name] = {
			url,
			...(probe ? { urlProbe: probe } : {}),
			errorType: type,
			...(absence.length ? { errorMsg: absence } : {}),
			...(presence.length ? { presenceMsg: presence } : {}),
			...(site.errors ? { unknownMsg: Object.keys(site.errors) } : {}),
			...(site.regexCheck ? { regexCheck: site.regexCheck } : {}),
			...(method !== 'GET' ? { request_method: method } : {}),
			...(site.requestPayload ? { request_payload: site.requestPayload } : {}),
			...(site.headers ? { headers: site.headers } : {}),
			...(tags.has('it') ? { italian: true } : {})
		};
	}
	return out;
}

if (process.argv[1]?.endsWith('update-maigret.js')) {
	const input = process.argv[2];
	if (!input) throw new Error('Usage: node scripts/update-maigret.js <maigret data.json>');
	const sites = convert(JSON.parse(readFileSync(input, 'utf8')));
	const output = {
		license:
			'Maigret site data, MIT License, Copyright (c) 2020-2026 Soxoj. Converted subset; see static/licenses/maigret.txt.',
		source: 'https://github.com/soxoj/maigret/blob/main/maigret/resources/data.json',
		retrieved: new Date().toISOString().slice(0, 10),
		sites
	};
	writeFileSync('backend/data/maigret-data.json', JSON.stringify(output, null, '\t') + '\n');
	console.log(`${Object.keys(sites).length} sites written`);
}
