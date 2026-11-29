// Added 2026 by realfulvio: CSV export for every tool. See ../../../NOTICE.
import { t } from '$lib/i18n/i18n.svelte.js';
import { isBlank } from './report.js';

const BOM = '\uFEFF';

/** @typedef {import('./report.js').Report} Report */
/** @typedef {import('./report.js').Cell} Cell */

/**
 * Quotes a value for CSV (RFC 4180) and defuses spreadsheet formulas: a value that a
 * spreadsheet would run as a formula (=, +, -, @, tab, CR) gets a leading apostrophe.
 * @param {unknown} value
 */
export function csvField(value) {
	let text = isBlank(/** @type {any} */ (value)) ? '' : String(value);
	if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
	return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** @param {Cell} cell @returns {[string, string]} */
function cellParts(cell) {
	if (cell && typeof cell === 'object') return [cell.text, cell.href ?? ''];
	return [isBlank(cell) ? '' : String(cell), ''];
}

/**
 * Renders a report as one long table, one value per row, so every tool exports the same
 * columns: section, block, row, field, value, link. Tables become one row per cell with
 * the row number, which keeps the file easy to filter and pivot in a spreadsheet.
 * @param {Report} report
 */
export function toCsv(report) {
	/** @type {unknown[][]} */
	const rows = [
		[
			t('export.csvSection'),
			t('export.csvBlock'),
			t('export.csvRow'),
			t('export.field'),
			t('export.value'),
			t('export.csvLink')
		],
		['', '', '', t('export.input'), report.input, ''],
		['', '', '', t('export.generated'), report.generatedAt, '']
	];

	for (const section of report.sections) {
		if (section.status === 'loading') {
			rows.push([section.title, '', '', '', t('export.loading'), '']);
			continue;
		}
		if (section.status === 'error') {
			rows.push([section.title, '', '', t('export.error'), section.error ?? '', '']);
			continue;
		}
		if (section.source) rows.push([section.title, '', '', t('export.source'), section.source, '']);
		for (const block of section.blocks) {
			const name = block.title ?? '';
			switch (block.type) {
				case 'fields':
					for (const field of block.rows)
						if (!isBlank(field.value))
							rows.push([section.title, name, '', field.label, field.value, field.href ?? '']);
					break;
				case 'table':
					block.rows.forEach((row, index) =>
						row.forEach((cell, column) => {
							const [value, link] = cellParts(cell);
							if (value || link)
								rows.push([section.title, name, index + 1, block.columns[column], value, link]);
						})
					);
					break;
				case 'list':
					block.items.forEach((item, index) => {
						const [value, link] = cellParts(item);
						rows.push([section.title, name, index + 1, '', value, link]);
					});
					break;
				case 'text':
					rows.push([section.title, name, '', '', block.text, '']);
			}
		}
	}

	// The BOM lets spreadsheet programs read the file as UTF-8.
	return `${BOM}${rows.map((row) => row.map(csvField).join(',')).join('\r\n')}\r\n`;
}
