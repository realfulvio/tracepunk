<!-- Modified 2026 by realfulvio for Cloudflare Workers; original attribution in NOTICE. -->
<script>
	import PageMeta from '$lib/components/PageMeta.svelte';
	import { onMount, onDestroy } from 'svelte';
	import ToolHeader from '$lib/components/ToolHeader.svelte';
	import LookupForm from '$lib/components/LookupForm.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import CopyButton from '$lib/components/CopyButton.svelte';
	import UsernameStatusFilters from '$lib/components/UsernameStatusFilters.svelte';
	import UsernameResultGroup from '$lib/components/UsernameResultGroup.svelte';
	import ExportMenu from '$lib/components/ExportMenu.svelte';
	import UsernameRemoval from '$lib/components/UsernameRemoval.svelte';
	import { ApiError, apiGet } from '$lib/api.js';
	import { remainingSites, replaceResult } from '$lib/username/session.js';
	import { runPool } from '$lib/username/pool.js';
	import {
		NSFW_CATEGORY,
		formatElapsed,
		foundUrls,
		groupByCategory,
		siteCategories,
		sortByRelevance,
		summarize
	} from '$lib/username/results.js';
	import { normalizeUsername } from '$lib/username/validate.js';
	import { VARIANT_MARKER, expandVariants } from '$lib/username/input.js';
	import { findLeads } from '$lib/username/leads.js';
	import { buildUsernameReport } from '$lib/username/report.js';
	import { t } from '$lib/i18n/i18n.svelte.js';

	const CONCURRENCY = 8;

	/** @typedef {{ id: string, name: string, category: string, unreliable: boolean, source?: string }} Site */
	/** @typedef {{ title: string | null, description: string | null, image: string | null }} Preview */
	/** @typedef {{ site: string, name: string, category: string, status: string, url: string | null, http_status: number | null, reason: string, unreliable?: boolean, source?: string, preview?: Preview | null }} Result */

	const IMAGES_KEY = 'usernameShowImages';

	/** @type {Site[]} */
	let sites = $state([]);
	let loadingSites = $state(true);
	let backendDown = $state(false);
	let error = $state('');

	let input = $state('');
	let includeNsfw = $state(false);
	let scanning = $state(false);
	let scannedName = $state('');
	let total = $state(0);
	/** @type {Result[]} */
	let results = $state([]);
	let selected = $state(['found']);
	let scanSites = $state([]);
	let remaining = $derived(remainingSites(scanSites, results));
	let retryable = $derived(remainingSites(scanSites, results, true));
	/** @type {AbortController | null} */
	let controller = null;

	/** @type {'category' | 'relevance'} */
	let sortMode = $state('relevance');
	let showImages = $state(false);
	/** Categories left out of the next scan; empty means all. */
	let excluded = $state(/** @type {string[]} */ ([]));
	let fromUrlNote = $state('');
	let startedAt = $state(0);
	let finishedAt = $state(0);
	let now = $state(0);
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let ticker;

	let counts = $derived(summarize(results));
	let groups = $derived(groupByCategory(results, selected));
	let relevant = $derived(sortByRelevance(results.filter((r) => selected.includes(r.status))));
	let found = $derived(sortByRelevance(results.filter((r) => r.status === 'found')));
	let urls = $derived(foundUrls(results));
	let leads = $derived(findLeads(results, scannedName));
	let variants = $derived(input.includes(VARIANT_MARKER) ? expandVariants(input.trim()) : []);
	let nsfwFiltered = $derived(
		includeNsfw ? sites : sites.filter((s) => s.category !== NSFW_CATEGORY)
	);
	let categories = $derived(siteCategories(nsfwFiltered));
	let targetSites = $derived(nsfwFiltered.filter((s) => !excluded.includes(s.category)));
	let elapsed = $derived(startedAt ? (finishedAt || now) - startedAt : 0);

	async function loadSites() {
		loadingSites = true;
		backendDown = false;
		error = '';
		try {
			const data = await apiGet('/api/username/sites');
			sites = data.sites;
		} catch (e) {
			if (e instanceof ApiError && e.unreachable) backendDown = true;
			else error = e instanceof Error ? e.message : String(e);
		} finally {
			loadingSites = false;
		}
	}

	onMount(() => {
		try {
			showImages = localStorage.getItem(IMAGES_KEY) === '1';
		} catch {
			// Blocked storage: pictures stay off.
		}
		loadSites();
	});
	onDestroy(() => {
		controller?.abort();
		clearInterval(ticker);
	});

	/** @param {boolean} value */
	function setShowImages(value) {
		showImages = value;
		try {
			localStorage.setItem(IMAGES_KEY, value ? '1' : '0');
		} catch {
			// The choice lasts until the page is closed.
		}
	}

	/** @param {string} id */
	function toggleCategory(id) {
		excluded = excluded.includes(id) ? excluded.filter((c) => c !== id) : [...excluded, id];
	}

	/** @param {string} value */
	async function scan(value) {
		if (value.includes(VARIANT_MARKER)) {
			error = t('username.variantsHint');
			return;
		}
		const { value: username, error: invalid, fromUrl } = normalizeUsername(value);
		if (invalid) {
			error = invalid;
			return;
		}
		if (!targetSites.length) {
			error = t('username.categoriesEmpty');
			return;
		}
		fromUrlNote = fromUrl ? t('username.fromUrl', { value: username }) : '';
		if (fromUrl) input = username;
		cancel();
		results = [];
		scannedName = username;
		startedAt = Date.now();
		finishedAt = 0;
		scanSites = targetSites.map((site) => ({ ...site }));
		total = scanSites.length;
		await runSites(scanSites);
	}

	async function runSites(list) {
		if (scanning || !list.length) return;
		const username = scannedName;
		const current = new AbortController();
		controller = current;
		error = '';
		scanning = true;
		finishedAt = 0;
		now = Date.now();
		clearInterval(ticker);
		ticker = setInterval(() => (now = Date.now()), 500);
		const record = (result) => {
			if (controller === current && !current.signal.aborted)
				results = replaceResult(results, result);
		};

		await runPool(
			list,
			async (site, signal) => {
				try {
					/** @type {Result} */
					const result = await apiGet('/api/username/check', {
						params: { username, site: site.id },
						signal
					});
					return { ...result, unreliable: site.unreliable };
				} catch (e) {
					if (
						controller === current &&
						!current.signal.aborted &&
						e instanceof ApiError &&
						e.unreachable
					) {
						backendDown = true;
						current.abort();
					}
					throw e;
				}
			},
			{
				concurrency: CONCURRENCY,
				signal: current.signal,
				onResult: record,
				onError: (e, site) =>
					record({
						site: site.id,
						name: site.name,
						category: site.category,
						status: 'error',
						url: null,
						http_status: null,
						reason: e instanceof Error ? e.message : String(e),
						unreliable: site.unreliable
					})
			}
		);

		if (controller === current) {
			scanning = false;
			controller = null;
			stopTimer();
		}
	}

	function stopTimer() {
		clearInterval(ticker);
		ticker = undefined;
		if (startedAt && !finishedAt) finishedAt = Date.now();
	}

	/** @param {string} handle */
	function scanLead(handle) {
		input = handle;
		scan(handle);
		if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	const buildReport = () =>
		buildUsernameReport({ username: scannedName, total, scanning, results });

	function cancel() {
		controller?.abort();
		controller = null;
		scanning = false;
		stopTimer();
	}
</script>

<PageMeta
	title="{t('tools.username.name')} — TRACE//PUNK"
	description={t('username.metaDescription')}
/>

<ToolHeader title={t('tools.username.name')} description={t('username.description')} />

<section class="panel" aria-labelledby="username-heading">
	<h2 id="username-heading">{t('username.heading')}</h2>
	<LookupForm
		bind:value={input}
		label={t('username.inputLabel')}
		placeholder={t('username.placeholder')}
		buttonLabel={t('username.scan')}
		busy={scanning || loadingSites || backendDown}
		onsubmit={scan}
	/>
	{#if variants.length > 1}
		<div class="chips" role="group" aria-label={t('username.variantsLabel')}>
			<span class="hint">{t('username.variantsHint')}</span>
			{#each variants as variant (variant)}
				<button type="button" class="chip" disabled={scanning} onclick={() => scanLead(variant)}
					>{variant}</button
				>
			{/each}
		</div>
	{/if}
	<label class="option">
		<input type="checkbox" bind:checked={includeNsfw} disabled={scanning} />
		{t('username.includeNsfw')}
	</label>
	{#if categories.length > 1}
		<details class="categories">
			<summary
				>{t('username.categoriesLabel')} ({categories.length -
					excluded.filter((id) => categories.some((c) => c.id === id))
						.length}/{categories.length})</summary
			>
			<div class="chips">
				<button type="button" class="chip" disabled={scanning} onclick={() => (excluded = [])}
					>{t('username.categoriesAll')}</button
				>
				<button
					type="button"
					class="chip"
					disabled={scanning}
					onclick={() => (excluded = categories.map((c) => c.id))}
					>{t('username.categoriesNone')}</button
				>
				{#each categories as category (category.id)}
					<label class="chip check">
						<input
							type="checkbox"
							checked={!excluded.includes(category.id)}
							disabled={scanning}
							onchange={() => toggleCategory(category.id)}
						/>
						{category.label} <span>{category.count}</span>
					</label>
				{/each}
			</div>
		</details>
	{/if}
	{#if fromUrlNote}<p>{fromUrlNote}</p>{/if}

	{#if backendDown}
		<div class="notice" role="alert">
			<p>
				<strong>{t('backend.down')}</strong>
				{t('backend.needed')}
			</p>
			<button type="button" onclick={loadSites}>{t('backend.retry')}</button>
		</div>
	{:else if error}
		<p class="error" role="alert">{error}</p>
	{:else if loadingSites}
		<p>{t('username.loadingSites')}</p>
	{:else}
		<p>{t('username.sitesToCheck', { count: targetSites.length })}</p>
	{/if}
	{#if total}
		<ExportMenu build={buildReport} />
	{/if}
</section>

{#if total}
	<section class="panel results" aria-labelledby="results-heading">
		<div class="results-head">
			<h2 id="results-heading">{t('username.resultsFor')} <strong>{scannedName}</strong></h2>
			<div class="actions">
				{#if scanning}
					<button type="button" class="cancel" onclick={cancel}>{t('username.cancel')}</button>
				{:else}
					{#if remaining.length}<button
							type="button"
							disabled={backendDown || loadingSites}
							onclick={() => runSites(remaining)}
							>{t('username.resume', { count: remaining.length })}</button
						>{/if}
					{#if retryable.length}<button
							type="button"
							disabled={backendDown || loadingSites}
							onclick={() => runSites(retryable)}
							>{t('username.retryFailed', { count: retryable.length })}</button
						>{/if}
				{/if}
				{#if urls}
					<CopyButton value={urls} label={t('username.copyUrls')} />
				{/if}
			</div>
		</div>

		<ProgressBar value={results.length / total} label={t('username.sitesChecked')} />
		<p aria-live="polite">
			{t('username.progress', { done: results.length, total })}{scanning ? '…' : '.'}
			<span class="stats"
				>· {t('username.foundCount', { count: counts.found ?? 0 })} · {t('username.elapsed', {
					time: formatElapsed(elapsed)
				})}</span
			>
		</p>

		<p class="hint">{t('username.sessionHint')}</p>
		<UsernameStatusFilters {counts} bind:selected />

		<div class="view-options">
			<div class="chips" role="radiogroup" aria-label={t('username.sortLabel')}>
				{#each ['relevance', 'category'] as mode (mode)}
					<button
						type="button"
						class="chip"
						role="radio"
						aria-checked={sortMode === mode}
						onclick={() => (sortMode = /** @type {'category' | 'relevance'} */ (mode))}
						>{t(`username.sort.${mode}`)}</button
					>
				{/each}
			</div>
			<label class="option" title={t('username.showImagesHint')}>
				<input
					type="checkbox"
					checked={showImages}
					onchange={(e) => setShowImages(e.currentTarget.checked)}
				/>
				{t('username.showImages')}
			</label>
		</div>
		{#if showImages}<p class="hint">{t('username.showImagesHint')}</p>{/if}

		{#if sortMode === 'relevance' ? relevant.length : groups.length}
			<div class="groups">
				{#if sortMode === 'relevance'}
					<UsernameResultGroup
						{showImages}
						group={{
							category: 'relevance',
							label: t('username.relevanceHeading'),
							results: relevant
						}}
					/>
				{:else}
					{#each groups as group (group.category)}
						<UsernameResultGroup {group} {showImages} />
					{/each}
				{/if}
			</div>
		{:else}
			<p>{scanning ? t('username.noResultsYet') : t('username.noResults')}</p>
		{/if}

		{#if leads.length}
			<section class="leads" aria-labelledby="leads-heading">
				<h3 id="leads-heading">{t('username.leadsTitle')}</h3>
				<p class="hint">{t('username.leadsHint')}</p>
				<ul>
					{#each leads as lead (lead.handle)}
						<li>
							<button
								type="button"
								class="chip"
								disabled={scanning}
								aria-label={t('username.leadsScan', { handle: lead.handle })}
								onclick={() => scanLead(lead.handle)}>{lead.handle}</button
							>
							<span>{t('username.leadsFrom', { sites: lead.sites.join(', ') })}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if found.length}
			<UsernameRemoval username={scannedName} results={found} />
		{/if}
	</section>
{/if}

<section class="notes" aria-label={t('username.aboutLabel')}>
	<p>
		<strong>{t('username.falsePositivesTitle')}</strong>
		{t('username.falsePositives')}
	</p>
	<p>
		{t('username.creditsBefore')}
		<a href="https://github.com/WebBreacher/WhatsMyName" target="_blank" rel="noopener noreferrer"
			>WhatsMyName</a
		>
		{t('username.creditsMiddle')}
		<a
			href="https://creativecommons.org/licenses/by-sa/4.0/"
			target="_blank"
			rel="noopener noreferrer">CC BY-SA 4.0</a
		>{t('common.period')}
	</p>
	<p>
		{t('username.creditsSherlockBefore')}
		<a href="https://github.com/sherlock-project/sherlock" target="_blank" rel="noopener noreferrer"
			>Sherlock</a
		>
		{t('username.creditsSherlockAfter')}
		<a href="https://github.com/soxoj/maigret" target="_blank" rel="noopener noreferrer">Maigret</a>
		{t('username.creditsMaigretAfter')}
	</p>
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.25rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
	}

	.results {
		margin-top: 1.5rem;
	}

	h2 {
		margin: 0;
		font-size: 1.15rem;
		overflow-wrap: anywhere;
	}

	.panel p {
		margin: 0;
		color: var(--color-text-dim);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}

	.panel p.error {
		color: var(--color-danger);
	}

	.option {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.85rem;
		color: var(--color-text-dim);
		cursor: pointer;
	}

	.option input {
		accent-color: var(--color-text);
	}

	.notice {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--color-danger);
		border-radius: var(--radius);
	}

	.notice p {
		color: var(--color-text);
	}

	.notice strong {
		color: var(--color-danger);
	}

	code {
		max-width: 100%;
		padding: 0.4rem 0.6rem;
		background: var(--color-surface);
		border-radius: var(--radius);
		font-family: var(--font-mono);
		font-size: 0.85rem;
		overflow-wrap: anywhere;
	}

	.results-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	button.cancel,
	.notice button {
		padding: 0.25rem 0.8rem;
		background: transparent;
		border: 1px solid var(--color-danger);
		border-radius: var(--radius);
		color: var(--color-danger);
		font-size: 0.8rem;
		cursor: pointer;
	}

	.notice button {
		border-color: var(--color-text-muted);
		color: var(--color-text);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.2rem 0.6rem;
		background: transparent;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
		color: var(--color-text-dim);
		font-size: 0.8rem;
		cursor: pointer;
	}

	.chip:hover:not(:disabled),
	.chip[aria-checked='true'] {
		border-color: var(--color-text);
		color: var(--color-text);
	}

	.chip.check span {
		color: var(--color-text-muted);
	}

	.chip input {
		accent-color: var(--color-text);
	}

	.categories summary {
		cursor: pointer;
		font-size: 0.85rem;
		color: var(--color-text-dim);
		margin-bottom: 0.5rem;
	}

	.hint {
		color: var(--color-text-muted);
		font-size: 0.8rem;
	}

	.stats {
		color: var(--color-text-dim);
	}

	.view-options {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.5rem;
		align-items: center;
	}

	.leads h3 {
		margin: 0 0 0.25rem;
		font-size: 1rem;
	}

	.leads ul {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
	}

	.leads li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.8rem;
		color: var(--color-text-muted);
	}

	.groups {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	.notes {
		margin-top: 2rem;
		color: var(--color-text-dim);
		font-size: 0.85rem;
	}

	.notes p {
		max-width: 50rem;
	}
</style>
