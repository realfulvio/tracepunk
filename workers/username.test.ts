/** Modified Workers-port tests for FreeOSINT-UI by kerlo (Kerlooo). */
import { describe, expect, it, vi } from 'vitest';
import { detect, handleUsername, mergeSherlock, parseSites, siteRequest, sites } from './username';
vi.mock('./http', async (importOriginal) => ({
	...(await importOriginal<typeof import('./http')>()),
	fetchText: vi.fn()
}));
import { fetchText } from './http';
const raw = {
	name: 'Example',
	uri_check: 'https://example.com/{account}',
	e_code: 200,
	e_string: 'profile',
	m_code: 404,
	m_string: 'missing'
};
const site = parseSites({ sites: [raw] })[0];
describe('WhatsMyName rules', () => {
	it('requires status and marker and preserves rate limit uncertainty', () => {
		expect(detect(site, 200, 'profile')[0]).toBe('found');
		expect(detect(site, 200, 'other')[0]).toBe('unknown');
		expect(detect(site, 404, 'missing')[0]).toBe('not_found');
		expect(detect(site, 403, 'denied')[0]).toBe('unknown');
		expect(detect({ ...site, m_code: 302, m_string: '' }, 302, '')[0]).toBe('not_found');
	});
	it('filters unsupported sites, deduplicates IDs and keeps protection metadata', () => {
		expect(
			parseSites({
				sites: [
					raw,
					{ ...raw, name: 'Example!' },
					{ ...raw, name: 'Invalid', valid: false },
					{ ...raw, uri_check: 'ftp://bad' },
					{ ...raw, name: 'Protected', protection: ['captcha'] }
				]
			}).map((s) => [s.id, s.unreliable])
		).toEqual([
			['example', false],
			['example-2', false],
			['protected', true]
		]);
	});
	it('substitutes stripped account names and keeps API-only profiles null', () => {
		expect(siteRequest({ ...site, strip_bad_char: '.' }, 'john.doe').check).toBe(
			'https://example.com/johndoe'
		);
		expect(
			siteRequest(
				{ ...site, uri_check: 'https://example.com/api', post_body: '{"u":"{account}"}' },
				'john'
			)
		).toEqual({
			account: 'john',
			check: 'https://example.com/api',
			body: '{"u":"john"}',
			profile: null
		});
	});
	it('loads bundled IDs and credits', async () => {
		expect(sites.size).toBeGreaterThan(500);
		expect(sites.has('github-user')).toBe(true);
		expect(await handleUsername(new URL('https://local/api/username/sites'))).toMatchObject({
			source: 'WhatsMyName',
			license: 'CC BY-SA 4.0'
		});
	});
	it.each(['', 'a b', 'x/../y', 'a'.repeat(65)])(
		'rejects invalid username %j before any request',
		async (username) => {
			vi.mocked(fetchText).mockClear();
			await expect(
				handleUsername(
					new URL(
						`https://local/api/username/check?site=github-user&username=${encodeURIComponent(username)}`
					)
				)
			).rejects.toMatchObject({ status: 422 });
			expect(fetchText).not.toHaveBeenCalled();
		}
	);
	it('returns a full check response from a bounded fetch', async () => {
		vi.mocked(fetchText).mockResolvedValue({
			status: 429,
			body: 'blocked',
			headers: new Headers(),
			complete: true
		});
		expect(
			await handleUsername(
				new URL('https://local/api/username/check?site=github-user&username=synthetic_test')
			)
		).toMatchObject({ site: 'github-user', http_status: 429, status: 'unknown' });
	});
});

it('does not report a match from an incomplete body', async () => {
	vi.mocked(fetchText).mockResolvedValue({
		status: 200,
		body: 'profile',
		headers: new Headers(),
		complete: false
	});
	expect(
		await handleUsername(
			new URL('https://local/api/username/check?site=github-user&username=synthetic_test')
		)
	).toMatchObject({
		status: 'unknown',
		reason: 'The response exceeded the size limit; detection is inconclusive.'
	});
});

describe('Sherlock rules', () => {
	const base = parseSites({ sites: [raw] });
	const merged = mergeSherlock(base, {
		Example: { url: 'https://example.com/{}', errorType: 'status_code' },
		Other: { url: 'https://www.example.com/u/{}', errorType: 'status_code' },
		Status: { url: 'https://status.test/{}', errorType: 'status_code', errorCode: 410 },
		Message: {
			url: 'https://message.test/{}',
			urlProbe: 'https://api.message.test/{}',
			errorType: 'message',
			errorMsg: ['Not here', 'Gone'],
			regexCheck: '^[a-z]+$'
		},
		Redirect: { url: 'https://redirect.test/{}', errorType: 'response_url' },
		Python: { url: 'https://python.test/{}', errorType: 'status_code', regexCheck: '(?i)^a$' },
		Post: {
			url: 'https://post.test/{}',
			errorType: 'status_code',
			request_method: 'POST',
			request_payload: { username: '{}' }
		},
		Adult: { url: 'https://adult.test/{}', errorType: 'status_code', isNSFW: true }
	});
	const byName = (name: string) => merged.find((s) => s.name === name)!;

	it('adds only sites not covered by WhatsMyName, including redirect rules', () => {
		expect(merged.map((s) => s.name)).toEqual([
			'Example',
			'Status',
			'Message',
			'Redirect',
			'Python',
			'Post',
			'Adult'
		]);
		expect(byName('Status')).toMatchObject({ id: 'sherlock-status', source: 'sherlock' });
		expect(byName('Adult').category).toBe('xx NSFW xx');
		expect(byName('Python').sherlock?.regex).toBeUndefined();
	});

	it('uses the probe URL for checks and the public URL for the profile', () => {
		expect(siteRequest(byName('Message'), 'john')).toMatchObject({
			check: 'https://api.message.test/john',
			profile: 'https://message.test/john'
		});
		const post = byName('Post');
		expect(post.method).toBe('POST');
		expect(post.headers['Content-Type']).toBe('application/json');
		expect(siteRequest(post, 'john').body).toBe('{"username":"john"}');
	});

	it('detects status-code rules', () => {
		const site = byName('Status');
		expect(detect(site, 200, '')[0]).toBe('found');
		expect(detect(site, 404, '')[0]).toBe('not_found');
		expect(detect(site, 301, '')[0]).toBe('not_found');
		expect(detect(site, 410, '')[0]).toBe('not_found');
		expect(detect(site, 429, '')[0]).toBe('unknown');
		expect(detect(site, 500, '')[0]).toBe('unknown');
	});

	it('detects message rules without trusting redirects', () => {
		const site = byName('Message');
		expect(detect(site, 200, 'Welcome')[0]).toBe('found');
		expect(detect(site, 200, 'User Gone')[0]).toBe('not_found');
		expect(detect(site, 404, 'Not here')[0]).toBe('not_found');
		expect(detect(site, 302, '')[0]).toBe('unknown');
		expect(detect(site, 403, 'Welcome')[0]).toBe('unknown');
	});

	it('detects redirect rules without following the redirect', () => {
		const site = byName('Redirect');
		expect(site.sherlock?.type).toBe('response_url');
		expect(detect(site, 200, '')[0]).toBe('found');
		expect(detect(site, 302, '')[0]).toBe('not_found');
		expect(detect(site, 404, '')[0]).toBe('not_found');
		expect(detect(site, 429, '')[0]).toBe('unknown');
		expect(detect(site, 500, '')[0]).toBe('unknown');
	});

	it('bundles Sherlock and the Italian pack with credits', async () => {
		const list = (await handleUsername(new URL('https://local/api/username/sites'))) as {
			sources: { id: string; license: string | null }[];
			sites: { id: string; source: string; category: string }[];
		};
		expect(list.sources.map((s) => s.id)).toEqual(['whatsmyname', 'sherlock', 'maigret', 'italia']);
		expect(list.sites.filter((s) => s.source === 'sherlock').length).toBeGreaterThan(150);
		const italian = list.sites.filter((s) => s.source === 'italia');
		expect(italian.length).toBeGreaterThanOrEqual(10);
		expect(italian.every((s) => s.category === 'italy')).toBe(true);
		expect(new Set(list.sites.map((s) => s.id)).size).toBe(list.sites.length);
	});

	it('rejects usernames the site does not accept without a request', async () => {
		const id = [...sites.values()].find(
			(s) => s.sherlock?.regex?.source === '^[A-Za-z0-9]{4,12}$'
		)?.id;
		expect(id).toBeDefined();
		vi.mocked(fetchText).mockClear();
		expect(
			await handleUsername(new URL(`https://local/api/username/check?site=${id}&username=a.b`))
		).toMatchObject({ status: 'not_found' });
		expect(fetchText).not.toHaveBeenCalled();
	});
});

describe('Maigret rules', () => {
	const base = parseSites({ sites: [raw] });
	const merged = mergeSherlock(
		base,
		{
			Example: { url: 'https://example.com/{}', errorType: 'status_code' },
			Both: {
				url: 'https://both.test/{}',
				errorType: 'message',
				errorMsg: ['No such user'],
				presenceMsg: ['profile-header'],
				unknownMsg: ['Please log in']
			},
			Presence: { url: 'https://presence.test/{}', errorType: 'message', presenceMsg: ['"id":'] },
			Forum: {
				url: 'https://forum.test/u/{}',
				errorType: 'response_url',
				italian: true
			}
		},
		'maigret'
	);
	const byName = (name: string) => merged.find((s) => s.name === name)!;

	it('adds Maigret sites with their own source and ids', () => {
		expect(merged.map((s) => s.name)).toEqual(['Example', 'Both', 'Presence', 'Forum']);
		expect(byName('Both')).toMatchObject({ id: 'maigret-both', source: 'maigret' });
		expect(byName('Forum').category).toBe('italy');
	});

	it('requires the profile marker and honours refusal markers', () => {
		const site = byName('Both');
		expect(detect(site, 200, '<div class="profile-header">')[0]).toBe('found');
		expect(detect(site, 200, '<div class="profile-header">No such user')[0]).toBe('not_found');
		expect(detect(site, 200, '<html>home page</html>')[0]).toBe('not_found');
		expect(detect(site, 200, 'Please log in')[0]).toBe('unknown');
		expect(detect(byName('Presence'), 200, '{"id": 3}')[0]).toBe('found');
		expect(detect(byName('Presence'), 200, '{}')[0]).toBe('not_found');
	});

	it('bundles a Maigret subset without adult or dating sites', async () => {
		const list = (await handleUsername(new URL('https://local/api/username/sites'))) as {
			sites: { id: string; name: string; source: string; category: string }[];
		};
		const maigret = list.sites.filter((s) => s.source === 'maigret');
		expect(maigret.length).toBeGreaterThan(200);
		expect(maigret.some((s) => s.category === 'italy')).toBe(true);
		expect(maigret.some((s) => /porn|sex|fetish|kink|bdsm|dating|escort/i.test(s.name))).toBe(
			false
		);
		expect(list.sites.length).toBeGreaterThan(1100);
	});
});

describe('Italian pack', () => {
	it('reads the MediaWiki API answers', () => {
		const wiki = sites.get('wikipedia-it')!;
		expect(wiki.source).toBe('italia');
		expect(siteRequest(wiki, 'Mario').profile).toBe('https://it.wikipedia.org/wiki/Utente:Mario');
		expect(detect(wiki, 200, '{"query":{"users":[{"userid":1,"name":"Mario"}]}}')[0]).toBe('found');
		expect(detect(wiki, 200, '{"query":{"users":[{"name":"X","missing":""}]}}')[0]).toBe(
			'not_found'
		);
	});
});

it('adds a profile preview to found profiles', async () => {
	vi.mocked(fetchText).mockResolvedValue({
		status: 200,
		body: '{"id": 1, "name": "Synthetic Test", "avatar_url": "https://avatars.test/1"}',
		headers: new Headers({ 'Content-Type': 'application/json' }),
		complete: true
	});
	expect(
		await handleUsername(
			new URL('https://local/api/username/check?site=github-user&username=synthetic_test')
		)
	).toMatchObject({
		status: 'found',
		preview: { title: 'Synthetic Test', image: 'https://avatars.test/1' }
	});
	vi.mocked(fetchText).mockResolvedValue({
		status: 404,
		body: '{"status": "404"}',
		headers: new Headers({ 'Content-Type': 'application/json' }),
		complete: true
	});
	expect(
		await handleUsername(
			new URL('https://local/api/username/check?site=github-user&username=synthetic_test')
		)
	).toMatchObject({ status: 'not_found', preview: null });
});
