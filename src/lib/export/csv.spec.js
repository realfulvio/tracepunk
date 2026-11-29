import { describe, expect, it } from 'vitest';
import { createReport, fields, list, section, table, text } from './report.js';
import { csvField, toCsv } from './csv.js';
import { FORMATS, findFormat } from './files.js';

const now = new Date('2026-10-03T19:52:30Z');

describe('csvField', () => {
	it('quotes separators and defuses formulas', () => {
		expect(csvField('plain')).toBe('plain');
		expect(csvField('a,b')).toBe('"a,b"');
		expect(csvField('say "hi"')).toBe('"say ""hi"""');
		expect(csvField('line\nbreak')).toBe('"line\nbreak"');
		expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
		expect(csvField('+39 333')).toBe("'+39 333");
		expect(csvField('@cmd')).toBe("'@cmd");
		expect(csvField(null)).toBe('');
		expect(csvField(0)).toBe('0');
	});
});

describe('toCsv', () => {
	it('writes every block as one value per row', () => {
		const report = createReport({
			tool: 'username',
			input: 'mario',
			now,
			sections: [
				section('Summary', [fields([{ label: 'Found', value: 2 }])], { source: 'WMN' }),
				section('Found', [
					table(
						['Site', 'Profile'],
						[['GitHub', { text: 'github.com/mario', href: 'https://github.com/mario' }]]
					),
					list(['a'], 'Extra'),
					text('note')
				]),
				{ title: 'Later', status: 'loading', blocks: [] },
				{ title: 'Broken', status: 'error', error: 'boom', blocks: [] }
			]
		});
		const csv = toCsv(report);
		expect(csv.startsWith('﻿Section,Block,Row,Field,Value,Link\r\n')).toBe(true);
		const lines = csv.slice(1).trimEnd().split('\r\n');
		expect(lines).toEqual([
			'Section,Block,Row,Field,Value,Link',
			',,,Input,mario,',
			',,,Generated,2026-10-03T19:52:30.000Z,',
			'Summary,,,Source,WMN,',
			'Summary,,,Found,2,',
			'Found,,1,Site,GitHub,',
			'Found,,1,Profile,github.com/mario,https://github.com/mario',
			'Found,Extra,1,,a,',
			'Found,,,,note,',
			'Later,,,,Still loading when the report was exported.,',
			'Broken,,,Error,boom,'
		]);
	});

	it('is offered as an export format', () => {
		expect(FORMATS.map((f) => f.id)).toContain('csv');
		expect(findFormat('csv')).toMatchObject({ extension: 'csv', mime: 'text/csv;charset=utf-8' });
	});
});
