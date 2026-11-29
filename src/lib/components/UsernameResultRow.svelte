<script>
	import { t } from '$lib/i18n/i18n.svelte.js';

	/**
	 * @type {{ result: { name: string, status: string, url: string | null, http_status: number | null, reason: string, unreliable?: boolean, preview?: { title: string | null, description: string | null, image: string | null } | null }, showImages?: boolean }}
	 */
	let { result, showImages = false } = $props();

	let imageFailed = $state(false);
	let preview = $derived(result.status === 'found' ? result.preview : null);

	const STATUSES = ['found', 'not_found', 'unknown', 'error'];
</script>

<li class="row">
	<span class="name">
		{result.name}
		{#if result.unreliable}
			<span class="flag" title={t('username.unreliable')}>*</span>
		{/if}
	</span>
	<span class={`status ${result.status}`}
		>{STATUSES.includes(result.status)
			? t(`username.rowStatus.${result.status}`)
			: result.status}</span
	>
	<span class="reason">{result.reason}</span>
	{#if result.url}
		<!-- External profile URL, so resolve() does not apply. -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -->
		<a
			href={result.url}
			target="_blank"
			rel="noopener noreferrer"
			aria-label={t('username.openProfile', { name: result.name })}
		>
			{t('username.open')}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{:else}
		<span></span>
	{/if}
	{#if preview}
		<div class="preview">
			{#if showImages && preview.image && !imageFailed}
				<!-- Hotlinked on request only, without a referrer: the site still sees the viewer's IP. -->
				<img
					src={preview.image}
					alt=""
					width="48"
					height="48"
					loading="lazy"
					decoding="async"
					referrerpolicy="no-referrer"
					crossorigin="anonymous"
					onerror={() => (imageFailed = true)}
				/>
			{/if}
			<div class="preview-text">
				{#if preview.title}<strong>{preview.title}</strong>{/if}
				{#if preview.description}<p>{preview.description}</p>{/if}
			</div>
		</div>
	{/if}
</li>

<style>
	.row {
		display: grid;
		grid-template-columns: 12rem 6.5rem minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.25rem 1rem;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--color-border);
		font-size: 0.875rem;
	}

	.row:hover {
		background: var(--color-surface);
	}

	.name {
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.flag {
		color: var(--color-text-dim);
		cursor: help;
	}

	.status {
		font-size: 0.8rem;
	}

	.status.found {
		color: var(--color-text);
		font-weight: 700;
	}

	.status.not_found {
		color: var(--color-text-muted);
	}

	.status.unknown {
		color: var(--color-text-dim);
	}

	.status.error {
		color: var(--color-danger);
	}

	.reason {
		color: var(--color-text-muted);
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}

	a {
		padding: 0.2rem 0.6rem;
		border: 1px solid var(--color-text-muted);
		border-radius: var(--radius);
		font-size: 0.8rem;
		text-decoration: none;
		white-space: nowrap;
	}

	a:hover {
		background: var(--color-text);
		color: var(--color-bg);
	}

	.preview {
		grid-column: 1 / -1;
		display: flex;
		gap: 0.75rem;
		align-items: flex-start;
		padding: 0.5rem 0.6rem;
		background: var(--color-surface);
		border-left: 2px solid var(--color-text-muted);
		border-radius: var(--radius);
	}

	.preview img {
		flex: none;
		width: 48px;
		height: 48px;
		object-fit: cover;
		border: 1px solid var(--color-border);
		border-radius: var(--radius);
	}

	.preview-text {
		min-width: 0;
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}

	.preview-text p {
		margin: 0.15rem 0 0;
		color: var(--color-text-dim);
	}

	@media (max-width: 48rem) {
		.row {
			grid-template-columns: minmax(0, 1fr) auto auto;
		}

		.reason {
			grid-column: 1 / -1;
			grid-row: 2;
		}

		.preview {
			grid-row: 3;
		}
	}
</style>
