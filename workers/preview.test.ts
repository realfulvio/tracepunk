import { describe, expect, it } from 'vitest';
import { decodeEntities, extractPreview } from './preview';

const html = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;
const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });

describe('extractPreview', () => {
	it('reads Open Graph data in any attribute order and resolves the picture', () => {
		expect(
			extractPreview(
				html(
					`<meta content="Mario Rossi (@mario)" property="og:title">
					 <meta name='description' content='Sviluppatore &#8211; Bondeno'>
					 <meta property=og:image content="/avatars/mario.png">`
				),
				headers,
				'https://example.com/mario',
				'Example'
			)
		).toEqual({
			title: 'Mario Rossi (@mario)',
			description: 'Sviluppatore – Bondeno',
			image: 'https://example.com/avatars/mario.png'
		});
	});

	it('falls back to <title> and drops generic or unsafe values', () => {
		expect(
			extractPreview(
				html(
					'<title>Example</title><meta property="og:image" content="http://insecure.test/a.png">'
				),
				headers,
				'https://example.com/x',
				'Example'
			)
		).toBeNull();
		expect(
			extractPreview(
				html(
					'<title> Mario\n on Example </title><meta property="og:image" content="javascript:alert(1)">'
				),
				headers,
				'https://example.com/x',
				'Example'
			)
		).toEqual({ title: 'Mario on Example', description: null, image: null });
	});

	it('reads name, bio and avatar from profile APIs', () => {
		const json = new Headers({ 'Content-Type': 'application/json' });
		expect(extractPreview('{"a":1}', json, 'https://x', 'X')).toBeNull();
		expect(extractPreview('not json {', new Headers(), 'https://x', 'X')).toBeNull();
		expect(
			extractPreview(
				JSON.stringify({
					data: { name: 'Mario', bio: 'Ciao', avatar_url: 'https://cdn.test/m.png' }
				}),
				json,
				'https://api.test/users/mario',
				'Test'
			)
		).toEqual({ title: 'Mario', description: 'Ciao', image: 'https://cdn.test/m.png' });
	});

	it('truncates long text', () => {
		const long = 'a'.repeat(1000);
		expect(
			extractPreview(html(`<meta name="description" content="${long}">`), headers, 'https://x', 'X')
				?.description
		).toHaveLength(400);
	});

	it('decodes entities safely', () => {
		expect(decodeEntities('&lt;b&gt; &amp;amp; &#x1F600; &#99999999; &bogus;')).toBe(
			'<b> &amp; 😀 &#99999999; &bogus;'
		);
	});
});
