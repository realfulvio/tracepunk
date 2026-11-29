import { describe, expect, it } from 'vitest';
import { expandVariants, extractUsername } from './input.js';

describe('extractUsername', () => {
	it.each([
		['https://x.com/mario_rossi?s=20', 'mario_rossi'],
		['instagram.com/mario.rossi/', 'mario.rossi'],
		['https://www.tiktok.com/@mario', 'mario'],
		['https://www.youtube.com/@mario/videos', 'mario'],
		['https://www.reddit.com/user/mario/', 'mario'],
		['https://www.linkedin.com/in/mario-rossi-123/', 'mario-rossi-123'],
		['https://medium.com/@mario', 'mario'],
		['https://t.me/mario', 'mario'],
		['https://mario.tumblr.com/', 'mario'],
		['https://mario.github.io/blog', 'mario'],
		['https://it.wikipedia.org/wiki/Utente:Mario', 'Mario'],
		['https://forum.italia.it/u/mario/summary', 'mario']
	])('reads %s', (input, handle) => {
		expect(extractUsername(input)).toEqual({ value: handle, fromUrl: true });
	});

	it('keeps plain handles', () => {
		expect(extractUsername('@mario')).toEqual({ value: 'mario', fromUrl: false });
		expect(extractUsername(' mario.rossi ')).toEqual({ value: 'mario.rossi', fromUrl: false });
	});

	it('returns an empty handle for a bare site URL', () => {
		expect(extractUsername('https://github.com/').value).toBe('');
	});
});

describe('expandVariants', () => {
	it('expands {?} into the usual separators', () => {
		expect(expandVariants('mario{?}rossi')).toEqual([
			'mariorossi',
			'mario_rossi',
			'mario-rossi',
			'mario.rossi'
		]);
	});

	it('returns the input when there is no marker and caps the list', () => {
		expect(expandVariants('mario')).toEqual(['mario']);
		expect(expandVariants('a{?}b{?}c{?}d').length).toBeLessThanOrEqual(16);
	});
});
