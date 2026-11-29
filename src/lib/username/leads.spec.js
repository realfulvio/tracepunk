import { describe, expect, it } from 'vitest';
import { findLeads } from './leads.js';

const found = (name, description, title = null) => ({
	status: 'found',
	name,
	preview: { title, description }
});

describe('findLeads', () => {
	it('collects mentions and profile links from found previews', () => {
		expect(
			findLeads(
				[
					found('GitHub', 'Dev. Twitter @mario_dev, blog https://mario.github.io'),
					found('Reddit', 'also @Mario_Dev and https://www.instagram.com/mario.pics/'),
					{ status: 'not_found', name: 'X', preview: { title: '@ignored', description: null } }
				],
				'mario'
			)
		).toEqual([
			{ handle: 'mario_dev', sites: ['GitHub', 'Reddit'] },
			{ handle: 'mario.pics', sites: ['Reddit'] }
		]);
	});

	it('skips the scanned handle, e-mail addresses and missing previews', () => {
		expect(
			findLeads(
				[
					found('A', 'write to mario@gmail.com or @mario'),
					{ status: 'found', name: 'B', preview: null }
				],
				'Mario'
			)
		).toEqual([]);
	});
});
