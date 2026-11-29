// Modified 2026 by realfulvio: accepts pasted profile URLs; original attribution in NOTICE.
import { t } from '$lib/i18n/i18n.svelte.js';
import { extractUsername } from './input.js';

/** Same rule as the backend (backend/app/wmn.py USERNAME_RE). */
const USERNAME_RE = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Cleans a username typed by the user: trims, drops a leading @ and reduces a pasted
 * profile URL to its handle.
 * @param {string} input
 * @returns {{ value: string, error: string | null, fromUrl: boolean }}
 */
export function normalizeUsername(input) {
	const { value, fromUrl } = extractUsername(input);
	if (!value) return { value, error: t('username.error.empty'), fromUrl };
	if (!USERNAME_RE.test(value)) return { value, error: t('username.error.invalid'), fromUrl };
	return { value, error: null, fromUrl };
}
