<script lang="ts">
	import { base } from '$app/paths';
	import { onDestroy, onMount } from 'svelte';
	import {
		DEFAULT_BRAILLE_OPTIONS,
		createUploadedIconAsset,
		generateBraille,
		type BrailleMode,
		type BrailleOptions,
		type BrailleResult,
		type IconAsset,
		type IconSource
	} from '$lib/braille/generator';
	import { CATALOG_LABELS, filterAssets, getCatalogAssets, type CatalogTab } from '$lib/icons';

	const tabs: IconSource[] = ['simple-icons', 'lucide', 'mdi', 'upload'];

	let activeTab = $state<IconSource>('simple-icons');
	let query = $state('');
	let selectedAsset = $state<IconAsset | null>(null);
	let uploadedAsset = $state<IconAsset | null>(null);
	let visibleLimit = $state(80);
	let options = $state<BrailleOptions>({ ...DEFAULT_BRAILLE_OPTIONS });
	let uploadMode = $state<BrailleMode>('alpha');
	type RenderRequest = { asset: IconAsset; options: BrailleOptions };
	let completed = $state.raw<{ request: RenderRequest; result: BrailleResult } | null>(null);
	let busy = $state(false);
	type Toast = { message: string; type: 'success' | 'error' };
	let toast = $state<Toast | null>(null);
	let toastTimeout: ReturnType<typeof setTimeout> | undefined;
	let theme = $state<'light' | 'dark'>('light');
	let themeWasSelected = false;

	type CatalogState = { status: 'loading' | 'error' } | { status: 'ready'; assets: IconAsset[] };
	let catalogs = $state.raw<Partial<Record<CatalogTab, CatalogState>>>({});
	let currentCatalog = $derived(activeTab === 'upload' ? undefined : catalogs[activeTab]);
	let currentAssets = $derived(
		activeTab === 'upload'
			? uploadedAsset
				? [uploadedAsset]
				: []
			: currentCatalog?.status === 'ready'
				? currentCatalog.assets
				: []
	);
	let matchedAssets = $derived(filterAssets(currentAssets, query));
	let visibleAssets = $derived(matchedAssets.slice(0, visibleLimit));
	let activeAsset = $derived(selectedAsset ?? visibleAssets[0] ?? null);
	let request: RenderRequest | null = $derived.by(() => {
		if (!activeAsset) return null;
		const mode = activeAsset.source === 'upload' ? uploadMode : 'alpha';
		return { asset: activeAsset, options: { ...options, mode } };
	});
	let result = $derived(completed?.request === request ? completed?.result : null);

	$effect(() => {
		const next = request;
		completed = null;
		busy = next !== null;
		if (!next) return;

		let cancelled = false;
		generateBraille(next.asset, next.options)
			.then((nextResult) => {
				if (!cancelled) completed = { request: next, result: nextResult };
			})
			.catch((cause: unknown) => {
				if (!cancelled) {
					showToast(
						cause instanceof Error ? cause.message : 'Could not generate Braille output.',
						'error'
					);
				}
			})
			.finally(() => {
				if (!cancelled) busy = false;
			});

		return () => {
			cancelled = true;
		};
	});

	async function loadCatalog(source: CatalogTab) {
		const status = catalogs[source]?.status;
		if (status === 'loading' || status === 'ready') return;

		catalogs = { ...catalogs, [source]: { status: 'loading' } };
		try {
			const assets = await getCatalogAssets(source);
			catalogs = { ...catalogs, [source]: { status: 'ready', assets } };
		} catch {
			catalogs = { ...catalogs, [source]: { status: 'error' } };
		}
	}

	function setTab(tab: IconSource) {
		activeTab = tab;
		query = '';
		visibleLimit = 80;
		selectedAsset = tab === 'upload' ? uploadedAsset : null;
		if (tab !== 'upload') void loadCatalog(tab);
	}

	function applyTheme(nextTheme: 'light' | 'dark') {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		localStorage.setItem('theme', nextTheme);
	}

	function toggleTheme() {
		themeWasSelected = true;
		applyTheme(theme === 'dark' ? 'light' : 'dark');
	}

	function selectAsset(asset: IconAsset) {
		selectedAsset = asset;
	}

	function updateNumberOption(key: 'columns' | 'rows' | 'threshold' | 'padding', value: string) {
		const parsed = Number(value);
		const limits = {
			columns: [8, 96],
			rows: [4, 48],
			threshold: [0, 255],
			padding: [0, 48]
		} as const;
		const [min, max] = limits[key];
		options = {
			...options,
			[key]: Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : min))
		};
	}

	function onUpload(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

		const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
		uploadMode = isSvg ? 'alpha' : 'luminance';
		uploadedAsset = createUploadedIconAsset(file);
		activeTab = 'upload';
		selectedAsset = uploadedAsset;
	}

	function showToast(message: string, type: Toast['type']) {
		toast = { message, type };
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => {
			toast = null;
		}, 4000);
	}

	async function copyText(value: string, label: string) {
		try {
			await navigator.clipboard.writeText(value);
			showToast(`${label} copied`, 'success');
		} catch {
			showToast(`Could not copy ${label.toLowerCase()}.`, 'error');
		}
	}

	function downloadText() {
		if (!result) return;

		const blob = new Blob([result.text], { type: 'text/plain;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');
		link.href = url;
		link.download = `${result.source.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'braille'}.txt`;
		link.click();
		URL.revokeObjectURL(url);
		showToast('Text file downloaded', 'success');
	}

	function asTemplateString() {
		return `const ${toIdentifier(result?.source.name ?? 'braille')} = ${JSON.stringify(result?.text ?? '')};`;
	}

	function asJson() {
		if (!result) return '{}';

		return JSON.stringify(
			{
				text: result.text,
				source: {
					id: result.source.id,
					source: result.source.source,
					name: result.source.name,
					licenseLabel: result.source.licenseLabel
				},
				options: result.options,
				size: {
					widthPx: result.widthPx,
					heightPx: result.heightPx,
					columns: result.columns,
					rows: result.rows
				}
			},
			null,
			2
		);
	}

	function toIdentifier(value: string) {
		const cleaned = value.replace(/[^a-zA-Z0-9]+(.)/g, (_, char: string) => char.toUpperCase());
		return `${cleaned.charAt(0).toLowerCase()}${cleaned.slice(1)}` || 'braille';
	}

	onDestroy(() => {
		if (toastTimeout) clearTimeout(toastTimeout);
	});

	onMount(() => {
		if (activeTab !== 'upload') void loadCatalog(activeTab);

		if (themeWasSelected) return;

		const savedTheme = localStorage.getItem('theme');
		const preferredTheme = window.matchMedia('(prefers-color-scheme: dark)').matches
			? 'dark'
			: 'light';
		applyTheme(savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : preferredTheme);
	});
</script>

<svelte:head>
	<title>Braille Icon Generator</title>
	<meta
		name="description"
		content="Generate Unicode Braille art from open-source icons and uploaded images."
	/>
</svelte:head>

<main
	class="flex min-h-svh flex-col bg-[#f4f1ea] text-[#131313] dark:bg-stone-950 dark:text-stone-100"
>
	{#if toast}
		<div class="pointer-events-none fixed inset-x-4 top-4 z-50 flex justify-end sm:inset-x-6">
			<div
				class={`pointer-events-auto flex max-w-sm items-start gap-3 border px-4 py-3 shadow-lg ${
					toast.type === 'error'
						? 'border-red-300 bg-red-950 text-red-100'
						: 'border-teal-200 bg-teal-950 text-teal-50'
				}`}
				data-testid="toast"
				role={toast.type === 'error' ? 'alert' : 'status'}
			>
				<p class="flex-1 text-sm font-medium">{toast.message}</p>
				<button
					type="button"
					class="-mr-1 -mt-1 px-1 text-lg leading-none opacity-80 hover:opacity-100"
					aria-label="Dismiss notification"
					onclick={() => (toast = null)}
				>
					×
				</button>
			</div>
		</div>
	{/if}

	<section class="border-b border-stone-300 bg-[#fbfaf6] dark:border-stone-700 dark:bg-stone-900">
		<div
			class="mx-auto flex w-full max-w-[112rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6"
		>
			<div class="flex min-w-0 items-center gap-3">
				<img src="{base}/icon-512.png" alt="" class="h-10 w-10 shrink-0 rounded-xl" />
				<h1
					class="text-2xl font-semibold tracking-normal text-stone-950 dark:text-stone-50 sm:text-3xl"
				>
					Braille Icon Generator
				</h1>
			</div>
			<div class="flex shrink-0 items-center gap-4">
				<div class="grid grid-cols-3 gap-2 text-xs sm:gap-3 sm:text-sm">
					<div>
						<p class="font-mono text-lg font-semibold">{result?.columns ?? options.columns}</p>
						<p class="text-stone-600 dark:text-stone-400">columns</p>
					</div>
					<div>
						<p class="font-mono text-lg font-semibold">{result?.rows ?? options.rows}</p>
						<p class="text-stone-600 dark:text-stone-400">rows</p>
					</div>
					<div>
						<p class="font-mono text-lg font-semibold">{currentAssets.length}</p>
						<p class="text-stone-600 dark:text-stone-400">assets</p>
					</div>
				</div>
				<button
					type="button"
					class="inline-flex h-10 w-10 items-center justify-center border border-stone-300 text-stone-700 hover:bg-stone-100 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-800"
					aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
					aria-pressed={theme === 'dark'}
					title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
					onclick={toggleTheme}
				>
					{#if theme === 'dark'}
						<svg
							class="h-5 w-5"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="4" />
							<path
								d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
							/>
						</svg>
					{:else}
						<svg
							class="h-5 w-5"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							aria-hidden="true"
						>
							<path d="M20.7 15.3A8 8 0 0 1 8.7 3.3 8 8 0 1 0 20.7 15.3Z" />
						</svg>
					{/if}
				</button>
			</div>
		</div>
	</section>

	<section
		class="mx-auto grid w-full max-w-[112rem] flex-1 gap-4 px-4 py-4 sm:px-6 md:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)] lg:grid-cols-[minmax(16rem,18rem)_minmax(0,1fr)_minmax(18rem,20rem)]"
	>
		<aside
			class="flex min-w-0 flex-col self-start border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-900 {activeTab ===
			'upload'
				? ''
				: 'md:self-stretch'}"
		>
			<div class="border-b border-stone-300 p-3 dark:border-stone-700">
				<div
					class="grid grid-cols-2 gap-1 rounded border border-stone-300 bg-stone-100 p-1 dark:border-stone-700 dark:bg-stone-800 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]"
				>
					{#each tabs as tab (tab)}
						<button
							type="button"
							class="h-9 whitespace-nowrap rounded-sm px-1 text-xs! font-semibold {activeTab === tab
								? 'bg-teal-700 text-white'
								: 'text-stone-700 hover:bg-white dark:text-stone-200 dark:hover:bg-stone-700'}"
							aria-pressed={activeTab === tab}
							onclick={() => setTab(tab)}
						>
							{CATALOG_LABELS[tab]}
						</button>
					{/each}
				</div>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-3 p-3">
				{#if activeTab === 'upload'}
					<label class="block">
						<span class="mb-2 block text-sm font-semibold text-stone-700 dark:text-stone-200"
							>Image file</span
						>
						<input
							class="block w-full min-w-0 cursor-pointer border border-stone-300 bg-white text-sm dark:border-stone-700 dark:bg-stone-800 file:mr-3 file:border-0 file:bg-stone-900 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white dark:file:bg-teal-700"
							type="file"
							accept="image/svg+xml,image/png,image/jpeg,image/webp"
							onchange={onUpload}
						/>
					</label>
					<p class="text-xs text-stone-600 dark:text-stone-400">SVG, PNG, JPEG or WebP</p>
				{:else}
					<label class="block">
						<span
							class="mb-2 flex items-center justify-between gap-3 text-sm font-semibold text-stone-700 dark:text-stone-200"
						>
							Search
							<span class="font-mono text-xs font-normal text-stone-500 dark:text-stone-400">
								{visibleAssets.length}/{matchedAssets.length}
							</span>
						</span>
						<input
							class="h-10 w-full border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-800"
							placeholder="name or id"
							bind:value={query}
							oninput={() => (visibleLimit = 80)}
						/>
					</label>

					<div
						class="h-52 overflow-auto border border-stone-300 dark:border-stone-700 md:min-h-52 md:flex-[1_1_0px] md:[contain:size]"
					>
						{#if !currentCatalog || currentCatalog.status === 'loading'}
							<p role="status" class="p-4 text-sm text-stone-600 dark:text-stone-400">
								Loading catalog…
							</p>
						{:else if currentCatalog.status === 'error'}
							<div class="space-y-2 p-4 text-sm">
								<p role="alert">Could not load the catalog.</p>
								<button
									type="button"
									class="font-semibold underline"
									onclick={() => setTab(activeTab)}>Retry</button
								>
							</div>
						{:else if visibleAssets.length === 0}
							<p class="p-4 text-sm text-stone-600 dark:text-stone-400">No matching icons.</p>
						{:else}
							{#each visibleAssets as asset (asset.id)}
								<button
									type="button"
									class="grid w-full grid-cols-[44px_minmax(0,1fr)] gap-3 border-b border-stone-200 p-2 text-left hover:bg-teal-50 dark:border-stone-700 {activeAsset?.id ===
									asset.id
										? 'bg-teal-100 dark:bg-teal-950'
										: 'bg-white dark:bg-stone-900'} dark:border-stone-700 dark:hover:bg-teal-950"
									onclick={() => selectAsset(asset)}
								>
									<span
										class="flex aspect-square items-center justify-center border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-800"
									>
										{#if asset.svg}
											<!-- eslint-disable-next-line svelte/no-at-html-tags -->
											{@html asset.svg}
										{:else}
											<span
												class="text-xs font-semibold uppercase text-stone-500 dark:text-stone-400"
												>img</span
											>
										{/if}
									</span>
									<span class="min-w-0">
										<span class="block truncate text-sm font-semibold">{asset.name}</span>
										<span
											class="block truncate font-mono text-xs text-stone-500 dark:text-stone-400"
											>{asset.id}</span
										>
									</span>
								</button>
							{/each}
							{#if visibleAssets.length < matchedAssets.length}
								<div class="p-3">
									<button
										type="button"
										class="h-10 w-full border border-stone-300 bg-white px-3 text-sm font-semibold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-stone-700"
										onclick={() => (visibleLimit += 80)}
									>
										Show more ({matchedAssets.length - visibleAssets.length})
									</button>
								</div>
							{/if}
						{/if}
					</div>
				{/if}
			</div>
		</aside>

		<section
			class="flex min-w-0 flex-col border border-stone-300 bg-[#101413] text-[#e8fff8] dark:border-stone-700"
		>
			<div
				class="flex flex-wrap items-center justify-between gap-3 border-b border-teal-900 px-4 py-3"
			>
				<div class="min-w-0">
					<p class="truncate text-sm font-semibold text-teal-200">
						{activeAsset?.name ?? 'Braille preview'}
					</p>
					<p class="truncate font-mono text-xs text-teal-500">
						{activeAsset?.id ?? 'Select an icon or upload an image'}
					</p>
				</div>
				{#if busy}
					<span class="font-mono text-xs text-teal-300">rendering</span>
				{/if}
			</div>

			<pre
				class="h-80 overflow-auto p-3 font-mono text-[12px] leading-[1.05] text-[#d7fff3] md:min-h-80 md:flex-[1_1_0px] md:[contain:size] md:p-4 lg:min-h-96 lg:text-sm"
				data-testid="braille-output">{result?.text ?? ''}</pre>
		</section>

		<aside
			class="grid min-w-0 content-start gap-4 md:col-span-2 md:grid-cols-2 md:items-start lg:col-span-1 lg:grid-cols-1"
		>
			<section class="border border-stone-300 bg-white p-4 dark:border-stone-700 dark:bg-stone-900">
				<h2
					class="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-stone-600 dark:text-stone-400"
				>
					Controls
				</h2>
				<div class="grid grid-cols-2 gap-x-4 gap-y-3">
					<label class="block">
						<span class="mb-1 flex justify-between text-sm font-semibold">
							Columns <span class="font-mono">{options.columns}</span>
						</span>
						<input
							class="w-full accent-teal-700"
							type="range"
							min="8"
							max="96"
							value={options.columns}
							oninput={(event) => updateNumberOption('columns', event.currentTarget.value)}
						/>
					</label>
					<label class="block">
						<span class="mb-1 flex justify-between text-sm font-semibold">
							Rows <span class="font-mono">{options.rows}</span>
						</span>
						<input
							class="w-full accent-teal-700"
							type="range"
							min="4"
							max="48"
							value={options.rows}
							oninput={(event) => updateNumberOption('rows', event.currentTarget.value)}
						/>
					</label>
					{#if activeTab === 'upload'}
						<label class="col-span-2 block text-sm font-semibold">
							<span class="mb-2 block">Conversion mode</span>
							<select
								class="h-10 w-full border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-800"
								bind:value={uploadMode}
								disabled={!uploadedAsset}
							>
								<option value="alpha">Transparency</option>
								<option value="luminance">Brightness (dark details)</option>
							</select>
						</label>
					{/if}
					<label class="block">
						<span class="mb-1 flex justify-between text-sm font-semibold">
							Threshold <span class="font-mono">{options.threshold}</span>
						</span>
						<input
							class="w-full accent-teal-700"
							type="range"
							min="0"
							max="255"
							value={options.threshold}
							oninput={(event) => updateNumberOption('threshold', event.currentTarget.value)}
						/>
					</label>
					<label class="block">
						<span class="mb-1 flex justify-between text-sm font-semibold">
							Padding <span class="font-mono">{options.padding}</span>
						</span>
						<input
							class="w-full accent-teal-700"
							type="range"
							min="0"
							max="48"
							value={options.padding}
							oninput={(event) => updateNumberOption('padding', event.currentTarget.value)}
						/>
					</label>
					<label class="col-span-2 block text-sm font-semibold">
						<span class="mb-2 block">Fit</span>
						<select
							class="h-10 w-full border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-800"
							value={options.fit}
							onchange={(event) =>
								(options = {
									...options,
									fit: event.currentTarget.value as BrailleOptions['fit']
								})}
						>
							<option value="contain">Contain</option>
							<option value="cover">Cover</option>
						</select>
					</label>
					<label class="flex items-center gap-2 text-sm font-semibold">
						<span>Invert</span>
						<input
							type="checkbox"
							class="h-5 w-5 accent-teal-700"
							checked={options.invert}
							onchange={(event) => (options = { ...options, invert: event.currentTarget.checked })}
						/>
					</label>
					<label class="flex items-center gap-2 text-sm font-semibold">
						<span>Trim whitespace</span>
						<input
							type="checkbox"
							class="h-5 w-5 accent-teal-700"
							checked={options.trimWhitespace}
							onchange={(event) =>
								(options = { ...options, trimWhitespace: event.currentTarget.checked })}
						/>
					</label>
				</div>
			</section>

			<section class="border border-stone-300 bg-white p-4 dark:border-stone-700 dark:bg-stone-900">
				<h2
					class="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-stone-600 dark:text-stone-400"
				>
					Export
				</h2>
				<div class="grid grid-cols-2 gap-2">
					<button
						type="button"
						class="h-10 bg-stone-900 px-3 text-sm font-semibold text-white disabled:opacity-40 dark:bg-teal-700 dark:hover:bg-teal-600"
						disabled={busy || !result}
						onclick={() => result && copyText(result.text, 'Text')}
					>
						Copy text
					</button>
					<button
						type="button"
						class="h-10 border border-stone-300 px-3 text-sm font-semibold disabled:opacity-40 dark:border-stone-700 dark:hover:bg-stone-800"
						disabled={busy || !result}
						onclick={downloadText}
					>
						Download .txt
					</button>
					<button
						type="button"
						class="h-10 border border-stone-300 px-3 text-sm font-semibold disabled:opacity-40 dark:border-stone-700 dark:hover:bg-stone-800"
						disabled={busy || !result}
						onclick={() => copyText(asTemplateString(), 'Template')}
					>
						Copy TS string
					</button>
					<button
						type="button"
						class="h-10 border border-stone-300 px-3 text-sm font-semibold disabled:opacity-40 dark:border-stone-700 dark:hover:bg-stone-800"
						disabled={busy || !result}
						onclick={() => copyText(asJson(), 'JSON')}
					>
						Copy JSON
					</button>
				</div>
			</section>
		</aside>
	</section>
</main>
