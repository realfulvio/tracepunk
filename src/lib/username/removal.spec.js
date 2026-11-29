import { describe, expect, it } from 'vitest';
import { removalRequest } from './removal.js';

describe('removalRequest', () => {
	it('writes an Italian request naming the account and profile', () => {
		const text = removalRequest({
			site: 'Example',
			username: 'mario',
			url: 'https://example.com/mario',
			lang: 'it'
		});
		expect(text).toContain('art. 17');
		expect(text).toContain('"mario" (https://example.com/mario)');
		expect(text).toContain('Spettabile Example,');
	});

	it('writes an English request without a profile URL', () => {
		const text = removalRequest({ site: 'Example', username: 'mario', url: null, lang: 'en' });
		expect(text).toContain('Article 17');
		expect(text).toContain('account "mario". Under');
	});
});
