/** Modified 2026 by realfulvio: Workers port of FreeOSINT-UI by kerlo (Kerlooo).
 * WhatsMyName data: Micah Hoffman and contributors, CC BY-SA 4.0.
 * Sherlock data: Sherlock Project, MIT (static/licenses/sherlock.txt).
 * Maigret data: Soxoj and contributors, MIT (static/licenses/maigret.txt).
 */
import data from '../backend/data/wmn-data.json';
import sherlockData from '../backend/data/sherlock-data.json';
import italianData from '../backend/data/italian-sites.json';
import maigretData from '../backend/data/maigret-data.json';
import { fetchText, HttpError } from './http';
import { extractPreview } from './preview';

export interface Site {
	id: string;
	name: string;
	category: string;
	uri_check: string;
	uri_pretty?: string;
	post_body?: string;
	/** HTTP method for Sherlock rules; WhatsMyName uses POST only with post_body. */
	method?: string;
	headers: Record<string, string>;
	e_code: number;
	e_string: string;
	m_code: number;
	m_string: string;
	strip_bad_char: string;
	unreliable: boolean;
	/** Catalogue the detection rules come from. */
	source: 'whatsmyname' | 'sherlock' | 'maigret' | 'italia';
	/** Sherlock or Maigret rules, used instead of the e_/m_ fields when present. */
	sherlock?: SherlockRule;
}
export interface SherlockRule {
	/** response_url: the site redirects away when the account is missing. */
	type: 'status_code' | 'message' | 'response_url';
	/** Status codes that mean "missing" on top of every non-2xx code. */
	errorCodes: number[];
	/** Any of these strings in the body means "missing" (message rules). */
	errorMessages: string[];
	/** Maigret: when set, one of these strings must be in the body for "found". */
	presenceMessages?: string[];
	/** Maigret: these strings mean the site refused to answer (login wall, captcha...). */
	unknownMessages?: string[];
	regex?: RegExp;
}
type RawSite = {
	name: string;
	uri_check: string;
	e_code: number;
	m_code: number;
	valid?: boolean;
	cat?: string;
	uri_pretty?: string;
	post_body?: string;
	headers?: Record<string, string>;
	e_string?: string;
	m_string?: string;
	strip_bad_char?: string;
	protection?: string[];
};
export function parseSites(
	input: { sites: RawSite[] },
	source: Site['source'] = 'whatsmyname',
	seen = new Set<string>()
): Site[] {
	return input.sites
		.filter((raw) => raw.valid !== false && /^https?:\/\//.test(raw.uri_check))
		.map((raw) => {
			const base =
				raw.name
					.toLowerCase()
					.replace(/[^a-z0-9]+/g, '-')
					.replace(/^-|-$/g, '') || 'site';
			let id = base,
				n = 2;
			while (seen.has(id)) id = `${base}-${n++}`;
			seen.add(id);
			return {
				...raw,
				id,
				category: raw.cat ?? 'misc',
				headers: raw.headers ?? {},
				e_code: Number(raw.e_code),
				m_code: Number(raw.m_code),
				e_string: raw.e_string ?? '',
				m_string: raw.m_string ?? '',
				strip_bad_char: raw.strip_bad_char ?? '',
				unreliable: !!raw.protection?.length,
				source
			};
		});
}

export type RawSherlockSite = {
	url: string;
	urlMain?: string;
	urlProbe?: string;
	errorType: string;
	errorMsg?: string | string[];
	errorCode?: number | number[];
	regexCheck?: string;
	request_method?: string;
	request_payload?: unknown;
	headers?: Record<string, string>;
	isNSFW?: boolean;
	/** Maigret extensions, written by scripts/update-maigret.js. */
	presenceMsg?: string[];
	unknownMsg?: string[];
	italian?: boolean;
};

const hostOf = (template: string) => {
	try {
		return new URL(template.replaceAll('{account}', 'x').replaceAll('{}', 'x')).hostname.replace(
			/^www\./,
			''
		);
	} catch {
		return '';
	}
};
const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '') || 'site';

/**
 * Adds the Sherlock (or Maigret) sites that the catalogues before them do not already cover
 * (same host or same name), translated to the shared Site shape. `response_url` rules work
 * without following redirects: a redirect answer means the account is missing.
 */
export function mergeSherlock(
	base: Site[],
	input: Record<string, RawSherlockSite>,
	source: 'sherlock' | 'maigret' = 'sherlock'
): Site[] {
	const hosts = new Set(base.flatMap((s) => [hostOf(s.uri_check), hostOf(s.uri_pretty ?? '')]));
	const names = new Set(base.map((s) => s.name.toLowerCase()));
	const ids = new Set(base.map((s) => s.id));
	const added: Site[] = [];
	for (const [name, raw] of Object.entries(input)) {
		if (!raw || typeof raw !== 'object' || typeof raw.url !== 'string') continue;
		if (!['status_code', 'message', 'response_url'].includes(raw.errorType)) continue;
		const profile = raw.url.replaceAll('{}', '{account}');
		const check = (raw.urlProbe ?? raw.url).replaceAll('{}', '{account}');
		if (!/^https?:\/\//.test(check) || !/^https?:\/\//.test(profile)) continue;
		const host = hostOf(profile);
		if (names.has(name.toLowerCase()) || (host && hosts.has(host))) continue;
		const method = (raw.request_method ?? (raw.request_payload ? 'POST' : 'GET')).toUpperCase();
		if (!['GET', 'POST', 'HEAD'].includes(method)) continue;
		let regex: RegExp | undefined;
		if (raw.regexCheck) {
			try {
				regex = new RegExp(raw.regexCheck);
			} catch {
				regex = undefined; // Python-only syntax: let the site answer instead.
			}
		}
		const strings = (value: unknown) =>
			[value ?? []].flat().filter((m): m is string => typeof m === 'string' && m !== '');
		const messages = strings(raw.errorMsg);
		const presence = strings(raw.presenceMsg);
		if (raw.errorType === 'message' && !messages.length && !presence.length) continue;
		let id = `${source}-${slug(name)}`,
			n = 2;
		while (ids.has(id)) id = `${source}-${slug(name)}-${n++}`;
		ids.add(id);
		hosts.add(host);
		const headers = { ...(raw.headers ?? {}) };
		let body: string | undefined;
		if (raw.request_payload !== undefined && raw.request_payload !== null && method === 'POST') {
			body = JSON.stringify(raw.request_payload).replaceAll('{}', '{account}');
			headers['Content-Type'] ??= 'application/json';
		}
		added.push({
			id,
			name,
			category: raw.isNSFW ? 'xx NSFW xx' : raw.italian ? 'italy' : 'misc',
			uri_check: check,
			uri_pretty: profile,
			post_body: body,
			method,
			headers,
			e_code: 200,
			e_string: '',
			m_code: 404,
			m_string: '',
			strip_bad_char: '',
			unreliable: false,
			source,
			sherlock: {
				type: raw.errorType as SherlockRule['type'],
				errorCodes: [raw.errorCode ?? []].flat().filter((c) => Number.isInteger(c)),
				errorMessages: messages,
				...(presence.length ? { presenceMessages: presence } : {}),
				...(raw.unknownMsg?.length ? { unknownMessages: strings(raw.unknownMsg) } : {}),
				regex
			}
		});
	}
	return [...base, ...added];
}

const wmnIds = new Set<string>();
export const sites = new Map(
	mergeSherlock(
		mergeSherlock(
			[
				...parseSites(data as { sites: RawSite[] }, 'whatsmyname', wmnIds),
				...parseSites(italianData as { sites: RawSite[] }, 'italia', wmnIds)
			],
			(sherlockData as unknown as { sites: Record<string, RawSherlockSite> }).sites
		),
		(maigretData as unknown as { sites: Record<string, RawSherlockSite> }).sites,
		'maigret'
	).map((site) => [site.id, site])
);
export function siteRequest(site: Site, username: string) {
	const account = [...username].filter((c) => !site.strip_bad_char.includes(c)).join('');
	const replace = (s: string) => s.replaceAll('{account}', account);
	const template = site.uri_pretty || (!site.post_body ? site.uri_check : undefined);
	return {
		account,
		check: replace(site.uri_check),
		body: site.post_body ? replace(site.post_body) : undefined,
		profile: template?.includes('{account}') ? replace(template) : null
	};
}
export function detect(site: Site, status: number, body: string): [string, string] {
	if (site.sherlock) return detectSherlock(site.sherlock, status, body);
	if (status === site.e_code && body.includes(site.e_string))
		return ['found', `HTTP ${status} and the profile marker is present`];
	if (status === site.m_code && (!site.m_string || body.includes(site.m_string)))
		return [
			'not_found',
			site.m_string
				? `HTTP ${status} and the 'not found' marker is present`
				: `HTTP ${status} (expected for missing accounts)`
		];
	if ([403, 429, 503].includes(status))
		return ['unknown', `HTTP ${status}: blocked or rate limited by the site`];
	return ['unknown', `HTTP ${status} did not match the expected responses`];
}
function detectSherlock(rule: SherlockRule, status: number, body: string): [string, string] {
	if ([403, 429, 503].includes(status))
		return ['unknown', `HTTP ${status}: blocked or rate limited by the site`];
	if (rule.errorCodes.includes(status))
		return ['not_found', `HTTP ${status} (listed as a missing-account code)`];
	const refusal = rule.unknownMessages?.find((m) => body.includes(m));
	if (refusal) return ['unknown', 'The site refused to answer (login wall or bot check).'];
	if (rule.type === 'response_url') {
		if (status >= 200 && status < 300) return ['found', `HTTP ${status} for the profile address`];
		if (status >= 300 && status < 400)
			return ['not_found', `HTTP ${status}: the site redirects away when the account is missing`];
		if (status === 404 || status === 410)
			return ['not_found', `HTTP ${status} (expected for missing accounts)`];
		return ['unknown', `HTTP ${status} did not match the expected responses`];
	}
	if (rule.type === 'status_code') {
		if (status >= 200 && status < 300) return ['found', `HTTP ${status} for the profile address`];
		if ((status >= 300 && status < 400) || status === 404 || status === 410)
			return ['not_found', `HTTP ${status} (expected for missing accounts)`];
		return ['unknown', `HTTP ${status} did not match the expected responses`];
	}
	const marker = rule.errorMessages.find((m) => body.includes(m));
	if (marker) return ['not_found', `HTTP ${status} and the 'not found' marker is present`];
	if (status >= 200 && status < 300) {
		if (!rule.presenceMessages)
			return ['found', `HTTP ${status} and no 'not found' marker in the page`];
		return rule.presenceMessages.some((m) => body.includes(m))
			? ['found', `HTTP ${status} and the profile marker is present`]
			: ['not_found', `HTTP ${status} but the profile marker is missing`];
	}
	if (status >= 300 && status < 400)
		return ['unknown', `HTTP ${status}: the site redirected and redirects are not followed`];
	return ['unknown', `HTTP ${status} did not match the expected responses`];
}
export async function handleUsername(url: URL): Promise<unknown> {
	if (url.pathname === '/api/username/sites')
		return {
			source: 'WhatsMyName',
			source_url: 'https://github.com/WebBreacher/WhatsMyName',
			license: 'CC BY-SA 4.0',
			sources: [
				{
					id: 'whatsmyname',
					name: 'WhatsMyName',
					url: 'https://github.com/WebBreacher/WhatsMyName',
					license: 'CC BY-SA 4.0'
				},
				{
					id: 'sherlock',
					name: 'Sherlock',
					url: 'https://github.com/sherlock-project/sherlock',
					license: 'MIT'
				},
				{
					id: 'maigret',
					name: 'Maigret',
					url: 'https://github.com/soxoj/maigret',
					license: 'MIT'
				},
				{ id: 'italia', name: 'TRACE//PUNK Italia', url: null, license: null }
			],
			sites: [...sites.values()].map(({ id, name, category, unreliable, source }) => ({
				id,
				name,
				category,
				unreliable,
				source
			}))
		};
	if (url.pathname !== '/api/username/check') throw new HttpError(404, 'Not found.');
	const username = url.searchParams.get('username') ?? '';
	if (!/^[A-Za-z0-9._-]{1,64}$/.test(username))
		throw new HttpError(422, "Invalid username: use letters, digits, '.', '_' or '-' (max 64).");
	const id = url.searchParams.get('site');
	if (id === null || id.length > 100) throw new HttpError(422, 'Invalid site.');
	const site = sites.get(id);
	if (!site) throw new HttpError(404, 'Unknown site.');
	const target = siteRequest(site, username);
	const result = {
		site: site.id,
		name: site.name,
		category: site.category,
		url: target.profile,
		http_status: null as number | null,
		status: 'error',
		reason: '',
		source: site.source,
		preview: null as ReturnType<typeof extractPreview>
	};
	if (!target.account)
		return {
			...result,
			reason: 'Username is empty once characters unsupported by this site are removed.'
		};
	if (site.sherlock?.regex && !site.sherlock.regex.test(target.account))
		return {
			...result,
			status: 'not_found',
			reason: 'This site does not accept usernames in this format.'
		};
	try {
		const response = await fetchText(target.check, {
			method: site.method ?? (target.body ? 'POST' : 'GET'),
			headers: site.headers,
			body: target.body
		});
		result.http_status = response.status;
		[result.status, result.reason] = response.complete
			? detect(site, response.status, response.body)
			: ['unknown', 'The response exceeded the size limit; detection is inconclusive.'];
		if (result.status === 'found' && target.profile)
			result.preview = extractPreview(response.body, response.headers, target.check, site.name);
	} catch (error) {
		result.reason =
			error instanceof Error && /timeout|abort|in time/i.test(error.name + ' ' + error.message)
				? 'The site did not answer in time.'
				: 'Request failed (HTTPError).';
	}
	return result;
}
