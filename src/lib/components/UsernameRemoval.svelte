<script>
	import CopyButton from '$lib/components/CopyButton.svelte';
	import { removalRequest } from '$lib/username/removal.js';
	import { t } from '$lib/i18n/i18n.svelte.js';

	/** Erasure request (GDPR art. 17) for one of the found accounts, for the account holder.
	 * @type {{ username: string, results: { site: string, name: string, url: string | null }[] }}
	 */
	let { username, results } = $props();

	let siteId = $state('');
	/** @type {'it' | 'en'} */
	let lang = $state('it');
	let chosen = $derived(results.find((r) => r.site === siteId) ?? results[0]);
	let text = $derived(
		chosen ? removalRequest({ site: chosen.name, username, url: chosen.url, lang }) : ''
	);
</script>

<details class="removal">
	<summary>{t('username.removalTitle')}</summary>
	<p>{t('username.removalHint')}</p>
	<div class="controls">
		<label>
			{t('username.removalAccount')}
			<select bind:value={siteId}>
				{#each results as result (result.site)}
					<option value={result.site}>{result.name}</option>
				{/each}
			</select>
		</label>
		<label>
			{t('username.removalLanguage')}
			<select bind:value={lang}>
				<option value="it">Italiano</option>
				<option value="en">English</option>
			</select>
		</label>
		<CopyButton value={text} label={t('username.removalTitle')} />
	</div>
	<textarea readonly rows="12" aria-label={t('username.removalTitle')}>{text}</textarea>
</details>

<style>
	.removal {
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		padding: 0.5rem 0.75rem;
	}

	summary {
		cursor: pointer;
		font-weight: 700;
		font-size: 0.9rem;
	}

	p {
		margin: 0.5rem 0;
		color: var(--color-text-dim);
		font-size: 0.85rem;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: flex-end;
		margin-bottom: 0.5rem;
		font-size: 0.8rem;
		color: var(--color-text-dim);
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	select,
	textarea {
		background: var(--color-bg);
		color: var(--color-text);
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		font: inherit;
	}

	select {
		padding: 0.25rem 0.4rem;
	}

	textarea {
		width: 100%;
		box-sizing: border-box;
		padding: 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.8rem;
		resize: vertical;
	}
</style>
