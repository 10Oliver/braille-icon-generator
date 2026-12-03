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
	import {
		ACCEPTED_IMAGE_ACCEPT,
		extractImageFromDataTransfer,
		formatFileSize,
		getImageFormatLabel,
		hasAnyFileInDataTransfer,
		isSupportedImageFile,
		isSvgFile,
		readImageFromClipboard
	} from '$lib/braille/upload';
	import { CATALOG_LABELS, filterAssets, getCatalogAssets, type CatalogTab } from '$lib/icons';

	const tabs: IconSource[] = ['simple-icons', 'lucide', 'mdi', 'upload'];

	let activeTab = $state<IconSource>('simple-icons');
	let query = $state('');
	let selectedAsset = $state<IconAsset | null>(null);
	let uploadedAsset = $state<IconAsset | null>(null);
	let uploadedPreviewUrl = $state<string | null>(null);
	let visibleLimit = $state(80);
	let options = $state<BrailleOptions>({ ...DEFAULT_BRAILLE_OPTIONS });
	let uploadMode = $state<BrailleMode>('alpha');
	type RenderRequest = { asset: IconAsset; options: BrailleOptions };
	let completed = $state.raw<{ request: RenderRequest; result: BrailleResult } | null>(null);
	let busy = $state(false);
	let isDragging = $state(false);
	let dragDepth = 0;
	let pastingClipboard = $state(false);
	let fileInputEl: HTMLInputElement | undefined = $state();
	let dropzoneEl: HTMLElement | undefined = $state();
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
		const file = uploadedAsset?.file;
		if (!file) {
			uploadedPreviewUrl = null;
			return;
		}
		const url = URL.createObjectURL(file);
		uploadedPreviewUrl = url;
		return () => {
			URL.revokeObjectURL(url);
		};
	});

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

	function applyUploadedFile(file: File, origin: NonNullable<IconAsset['origin']>): boolean {
		if (!isSupportedImageFile(file)) {
			showToast('Unsupported file format. Use SVG, PNG, JPEG, or WebP.', 'error');
			return false;
		}

		uploadMode = isSvgFile(file) ? 'alpha' : 'luminance';
		uploadedAsset = createUploadedIconAsset(file, origin);
		activeTab = 'upload';
		selectedAsset = uploadedAsset;
		return true;
	}

	function onUpload(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		applyUploadedFile(file, 'file');
		input.value = '';
	}

	function clearUploadedAsset() {
		uploadedAsset = null;
		if (activeTab === 'upload') selectedAsset = null;
		if (fileInputEl) fileInputEl.value = '';
	}

	function handleDragEnter(event: DragEvent) {
		if (!hasAnyFileInDataTransfer(event.dataTransfer)) return;
		event.preventDefault();
		dragDepth += 1;
		isDragging = true;
	}

	function handleDragOver(event: DragEvent) {
		if (!hasAnyFileInDataTransfer(event.dataTransfer)) return;
		event.preventDefault();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'copy';
		}
		isDragging = true;
	}

	function handleDragLeave(event: DragEvent) {
		if (!isDragging) return;
		event.preventDefault();
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) {
			isDragging = false;
		}
	}

	async function handleDrop(event: DragEvent) {
		event.preventDefault();
		dragDepth = 0;
		isDragging = false;

		const file = await extractImageFromDataTransfer(event.dataTransfer);
		if (file) {
			if (applyUploadedFile(file, 'drop')) {
				showToast('Image loaded from drop', 'success');
			}
			return;
		}

		if (hasAnyFileInDataTransfer(event.dataTransfer)) {
			showToast('Unsupported file format. Use SVG, PNG, JPEG, or WebP.', 'error');
		}
	}

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		if (target.isContentEditable) return true;
		if (target instanceof HTMLTextAreaElement) return true;
		if (target instanceof HTMLInputElement) {
			return !['file', 'checkbox', 'radio', 'range', 'button', 'submit'].includes(target.type);
		}
		return false;
	}

	async function handleWindowPaste(event: ClipboardEvent) {
		if (isEditableTarget(event.target)) return;

		const file = await extractImageFromDataTransfer(event.clipboardData);
		if (file) {
			event.preventDefault();
			if (applyUploadedFile(file, 'clipboard')) {
				showToast('Image pasted from clipboard', 'success');
			}
			return;
		}

		if (dropzoneEl && document.activeElement && dropzoneEl.contains(document.activeElement)) {
			event.preventDefault();
			showToast('No supported image found in clipboard.', 'error');
		}
	}

	async function pasteFromClipboard() {
		if (pastingClipboard) return;
		pastingClipboard = true;
		try {
			const response = await readImageFromClipboard();
			if ('error' in response) {
				showToast(response.error, 'error');
				return;
			}
			if (applyUploadedFile(response.file, 'clipboard')) {
				showToast('Image pasted from clipboard', 'success');
			}
		} finally {
			pastingClipboard = false;
		}
	}

	function originLabel(origin: IconAsset['origin']): string {
		if (origin === 'clipboard') return 'Clipboard';
		if (origin === 'drop') return 'Dropped';
		return 'File';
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

<svelte:window onpaste={handleWindowPaste} />

<svelte:head>
	<title>Braille Icon Generator</title>
	<meta
		name="description"
		content="Generate Unicode Braille art from open-source icons, uploaded files, and clipboard images."
	/>
</svelte:head>

<main
	class="flex min-h-svh flex-col bg-[#f4f1ea] text-[#131313] transition-colors duration-200 dark:bg-[#0c0d0d] dark:text-stone-100"
>
	{#if toast}
		<div class="pointer-events-none fixed inset-x-4 top-4 z-50 flex justify-end sm:inset-x-6">
			<div
				class={`pointer-events-auto flex max-w-sm items-center gap-3 rounded-xl border px-4 py-3 shadow-lg backdrop-blur-sm ${
					toast.type === 'error'
						? 'border-red-400/50 bg-red-950/95 text-red-100'
						: 'border-teal-400/40 bg-teal-950/95 text-teal-50'
				}`}
				data-testid="toast"
				role={toast.type === 'error' ? 'alert' : 'status'}
			>
				<span
					class={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
						toast.type === 'error' ? 'bg-red-500/20 text-red-300' : 'bg-teal-500/20 text-teal-300'
					}`}
					aria-hidden="true"
				>
					{#if toast.type === 'error'}
						<svg
							class="h-4 w-4"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
						>
							<circle cx="12" cy="12" r="9" />
							<path d="M12 8v5M12 16h.01" />
						</svg>
					{:else}
						<svg
							class="h-4 w-4"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
						>
							<path d="m5 13 4 4L19 7" />
						</svg>
					{/if}
				</span>
				<p class="flex-1 text-sm font-medium">{toast.message}</p>
				<button
					type="button"
					class="rounded-md p-1 text-base leading-none opacity-75 transition hover:bg-white/10 hover:opacity-100"
					aria-label="Dismiss notification"
					onclick={() => (toast = null)}
				>
					×
				</button>
			</div>
		</div>
	{/if}

	<header
		class="border-b border-stone-200/90 bg-[#fbfaf6]/90 backdrop-blur-sm dark:border-stone-800 dark:bg-stone-900/80"
	>
		<div
			class="mx-auto flex w-full max-w-[112rem] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 sm:px-6"
		>
			<div class="flex min-w-0 items-center gap-3">
				<img src="{base}/icon-512.png" alt="" class="h-10 w-10 shrink-0 rounded-xl" />
				<div class="min-w-0">
					<h1
						class="truncate text-xl font-semibold tracking-tight text-stone-950 dark:text-stone-50 sm:text-2xl"
					>
						Braille Icon Generator
					</h1>
					<p class="hidden text-xs text-stone-500 dark:text-stone-400 sm:block">
						Convert open-source icons, files, or clipboard images into Unicode Braille
					</p>
				</div>
			</div>

			<div class="flex shrink-0 items-center gap-3">
				<div class="hidden items-center gap-2 sm:flex">
					<div
						class="flex items-baseline gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-800 dark:bg-stone-950/60"
					>
						<span class="font-mono text-sm font-semibold tabular-nums"
							>{result?.columns ?? options.columns}</span
						>
						<span class="text-xs text-stone-500 dark:text-stone-400">cols</span>
					</div>
					<div
						class="flex items-baseline gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-800 dark:bg-stone-950/60"
					>
						<span class="font-mono text-sm font-semibold tabular-nums"
							>{result?.rows ?? options.rows}</span
						>
						<span class="text-xs text-stone-500 dark:text-stone-400">rows</span>
					</div>
					<div
						class="flex items-baseline gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 dark:border-stone-800 dark:bg-stone-950/60"
					>
						<span class="font-mono text-sm font-semibold tabular-nums">{currentAssets.length}</span>
						<span class="text-xs text-stone-500 dark:text-stone-400">assets</span>
					</div>
				</div>

				<button
					type="button"
					class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 shadow-2xs transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200 dark:hover:bg-stone-700"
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
	</header>

	<section
		class="mx-auto grid w-full max-w-[112rem] flex-1 gap-4 px-4 py-4 sm:px-6 md:grid-cols-[minmax(17rem,1fr)_minmax(0,2fr)] lg:grid-cols-[minmax(18rem,20rem)_minmax(0,1fr)_minmax(18rem,20rem)]"
	>
		<aside
			class="flex min-w-0 flex-col rounded-xl border border-stone-200/90 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900 md:self-stretch"
		>
			<div class="border-b border-stone-200/80 p-3 dark:border-stone-800">
				<div
					class="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1 dark:bg-stone-800/90 sm:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))]"
				>
					{#each tabs as tab (tab)}
						<button
							type="button"
							class="h-8 whitespace-nowrap rounded-md px-1.5 text-xs! font-semibold transition-all {activeTab ===
							tab
								? 'bg-teal-700 text-white shadow-xs dark:bg-teal-600'
								: 'text-stone-600 hover:bg-white/80 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-700/70 dark:hover:text-white'}"
							aria-pressed={activeTab === tab}
							onclick={() => setTab(tab)}
						>
							{CATALOG_LABELS[tab]}
						</button>
					{/each}
				</div>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-3 p-3.5">
				{#if activeTab === 'upload'}
					<div class="flex flex-col gap-3">
						<div
							bind:this={dropzoneEl}
							role="region"
							aria-label="Image upload and clipboard paste area"
							class={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition-all ${
								isDragging
									? 'border-teal-500 bg-teal-50/80 dark:border-teal-400 dark:bg-teal-950/40'
									: 'border-stone-300 bg-stone-50/70 hover:border-stone-400 dark:border-stone-700 dark:bg-stone-800/40 dark:hover:border-stone-600'
							}`}
							ondragenter={handleDragEnter}
							ondragover={handleDragOver}
							ondragleave={handleDragLeave}
							ondrop={handleDrop}
						>
							<input
								bind:this={fileInputEl}
								id="image-file-input"
								class="sr-only"
								type="file"
								accept={ACCEPTED_IMAGE_ACCEPT}
								aria-label="Image file"
								onchange={onUpload}
							/>

							<div
								class={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
									isDragging
										? 'border-teal-300 bg-teal-100 text-teal-700 dark:border-teal-700 dark:bg-teal-900/60 dark:text-teal-300'
										: 'border-stone-200 bg-white text-stone-600 shadow-2xs dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
								}`}
								aria-hidden="true"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
									<polyline points="17 8 12 3 7 8" />
									<line x1="12" y1="3" x2="12" y2="15" />
								</svg>
							</div>

							<p class="text-sm font-semibold text-stone-900 dark:text-stone-100">
								{isDragging ? 'Drop image to convert' : 'Drop an image or paste'}
							</p>
							<p class="mt-1 text-xs text-stone-500 dark:text-stone-400">
								SVG, PNG, JPEG, or WebP · Press
								<kbd
									class="rounded border border-stone-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-stone-700 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-300"
									>Ctrl+V</kbd
								>
								anywhere
							</p>

							<div class="mt-4 flex w-full flex-col gap-2 sm:flex-row">
								<label
									for="image-file-input"
									class="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-stone-900 px-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-stone-800 dark:bg-teal-600 dark:hover:bg-teal-500"
								>
									<svg
										class="h-3.5 w-3.5 shrink-0"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<path
											d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"
										/>
										<polyline points="14 2 14 8 20 8" />
									</svg>
									Browse file
								</label>
								<button
									type="button"
									class="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 shadow-2xs transition hover:bg-stone-100 disabled:opacity-50 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700"
									disabled={pastingClipboard}
									onclick={pasteFromClipboard}
								>
									<svg
										class="h-3.5 w-3.5 shrink-0"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
										<path
											d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"
										/>
									</svg>
									{pastingClipboard ? 'Pasting…' : 'Paste image'}
								</button>
							</div>
						</div>

						{#if uploadedAsset?.file}
							<div
								class="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-2.5 dark:border-stone-700/80 dark:bg-stone-800/50"
								data-testid="uploaded-asset-card"
							>
								<div
									class="checkerboard-bg flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stone-200 dark:border-stone-700"
								>
									{#if uploadedPreviewUrl}
										<img
											src={uploadedPreviewUrl}
											alt={uploadedAsset.name}
											class="h-full w-full object-contain p-1"
										/>
									{/if}
								</div>
								<div class="min-w-0 flex-1">
									<p class="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
										{uploadedAsset.name}
									</p>
									<p class="truncate font-mono text-[11px] text-stone-500 dark:text-stone-400">
										{uploadedAsset.id}
									</p>
									<div class="mt-1 flex flex-wrap items-center gap-1.5">
										<span
											class="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-teal-800 dark:bg-teal-950 dark:text-teal-300"
										>
											{getImageFormatLabel(uploadedAsset.file)}
										</span>
										<span
											class="rounded bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-medium text-stone-700 dark:bg-stone-700 dark:text-stone-200"
										>
											{originLabel(uploadedAsset.origin)}
										</span>
										<span class="font-mono text-[10px] text-stone-500 dark:text-stone-400">
											{formatFileSize(uploadedAsset.file.size)}
										</span>
									</div>
								</div>
								<button
									type="button"
									class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-700 dark:hover:text-stone-100"
									aria-label="Clear uploaded image"
									title="Clear image"
									onclick={clearUploadedAsset}
								>
									<svg
										class="h-4 w-4"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<path d="M18 6 6 18M6 6l12 12" />
									</svg>
								</button>
							</div>
						{/if}
					</div>
				{:else}
					<label class="block">
						<span
							class="mb-1.5 flex items-center justify-between gap-3 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400"
						>
							Search
							<span
								class="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] font-medium normal-case tracking-normal text-stone-600 dark:bg-stone-800 dark:text-stone-300"
							>
								{visibleAssets.length}/{matchedAssets.length}
							</span>
						</span>
						<div class="relative">
							<svg
								class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<circle cx="11" cy="11" r="8" />
								<path d="m21 21-4.3-4.3" />
							</svg>
							<input
								class="h-10 w-full rounded-lg border border-stone-200 bg-stone-50/70 pl-9 pr-8 text-sm transition placeholder:text-stone-400 focus:border-teal-600 focus:bg-white dark:border-stone-700 dark:bg-stone-800/70 dark:placeholder:text-stone-500 dark:focus:border-teal-500 dark:focus:bg-stone-800"
								placeholder="name or id"
								bind:value={query}
								oninput={() => (visibleLimit = 80)}
							/>
							{#if query}
								<button
									type="button"
									class="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
									aria-label="Clear search"
									onclick={() => {
										query = '';
										visibleLimit = 80;
									}}
								>
									×
								</button>
							{/if}
						</div>
					</label>

					<div
						class="h-56 overflow-auto rounded-lg border border-stone-200/90 bg-stone-50/40 p-1.5 dark:border-stone-800 dark:bg-stone-950/30 md:min-h-56 md:flex-[1_1_0px] md:[contain:size]"
					>
						{#if !currentCatalog || currentCatalog.status === 'loading'}
							<p role="status" class="p-4 text-sm text-stone-500 dark:text-stone-400">
								Loading catalog…
							</p>
						{:else if currentCatalog.status === 'error'}
							<div class="space-y-2 p-4 text-sm">
								<p role="alert">Could not load the catalog.</p>
								<button
									type="button"
									class="font-semibold text-teal-700 underline dark:text-teal-400"
									onclick={() => setTab(activeTab)}>Retry</button
								>
							</div>
						{:else if visibleAssets.length === 0}
							<p class="p-4 text-sm text-stone-500 dark:text-stone-400">No matching icons.</p>
						{:else}
							<div class="space-y-1">
								{#each visibleAssets as asset (asset.id)}
									<button
										type="button"
										class="grid w-full grid-cols-[40px_minmax(0,1fr)] items-center gap-3 rounded-lg border p-2 text-left transition-colors {activeAsset?.id ===
										asset.id
											? 'border-teal-500/60 bg-teal-50/90 dark:border-teal-600/60 dark:bg-teal-950/60'
											: 'border-transparent bg-white hover:border-stone-200 hover:bg-stone-50 dark:bg-stone-900/70 dark:hover:border-stone-700 dark:hover:bg-stone-800/80'}"
										onclick={() => selectAsset(asset)}
									>
										<span
											class="flex aspect-square items-center justify-center rounded-md border border-stone-200 bg-white p-1.5 dark:border-stone-700 dark:bg-stone-800"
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
							</div>
							{#if visibleAssets.length < matchedAssets.length}
								<div class="p-2">
									<button
										type="button"
										class="h-9 w-full rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-stone-700"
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
			class="flex min-w-0 flex-col overflow-hidden rounded-xl border border-stone-300/80 bg-[#0d1211] text-[#e8fff8] shadow-sm dark:border-stone-800"
		>
			<div
				class="flex flex-wrap items-center justify-between gap-3 border-b border-teal-900/60 bg-[#111817] px-4 py-3"
			>
				<div class="min-w-0">
					<p class="truncate text-sm font-semibold text-teal-100">
						{activeAsset?.name ?? 'Braille preview'}
					</p>
					<p class="truncate font-mono text-xs text-teal-500">
						{activeAsset?.id ?? 'Select an icon, drop a file, or paste from clipboard'}
					</p>
				</div>
				<div class="flex items-center gap-2">
					{#if result}
						<span
							class="rounded-md border border-teal-900/80 bg-teal-950/60 px-2 py-0.5 font-mono text-[11px] text-teal-300"
						>
							{result.widthPx}×{result.heightPx}px
						</span>
					{/if}
					{#if busy}
						<span
							class="inline-flex items-center gap-1.5 rounded-md bg-teal-950 px-2 py-0.5 font-mono text-xs text-teal-300"
						>
							<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-400"></span>
							rendering
						</span>
					{/if}
				</div>
			</div>

			{#if !activeAsset && activeTab === 'upload' && !busy}
				<div
					class="flex h-80 flex-col items-center justify-center gap-3 p-6 text-center md:min-h-80 md:flex-[1_1_0px] lg:min-h-96"
				>
					<pre class="sr-only" data-testid="braille-output">{result?.text ?? ''}</pre>
					<div
						class="flex h-12 w-12 items-center justify-center rounded-xl border border-teal-900/70 bg-teal-950/50 text-teal-300"
						aria-hidden="true"
					>
						<svg
							class="h-6 w-6"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
						>
							<rect width="18" height="18" x="3" y="3" rx="2" />
							<circle cx="9" cy="9" r="2" />
							<path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
						</svg>
					</div>
					<div class="max-w-xs space-y-1">
						<p class="text-sm font-medium text-teal-100">Ready for your image</p>
						<p class="text-xs text-teal-400/80">
							Browse or drop an SVG, PNG, JPEG, or WebP file, or press Ctrl+V / ⌘V to paste from
							clipboard.
						</p>
					</div>
				</div>
			{:else}
				<pre
					class="h-80 overflow-auto p-4 font-mono text-[12px] leading-[1.05] text-[#d7fff3] md:min-h-80 md:flex-[1_1_0px] md:[contain:size] md:p-5 lg:min-h-96 lg:text-sm"
					data-testid="braille-output">{result?.text ?? ''}</pre>
			{/if}
		</section>

		<aside
			class="grid min-w-0 content-start gap-4 md:col-span-2 md:grid-cols-2 md:items-start lg:col-span-1 lg:grid-cols-1"
		>
			<section
				class="rounded-xl border border-stone-200/90 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
			>
				<h2
					class="mb-3.5 text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400"
				>
					Controls
				</h2>
				<div class="grid grid-cols-2 gap-x-4 gap-y-4">
					<label class="block">
						<span class="mb-2 flex items-center justify-between text-xs font-semibold">
							Columns
							<span
								class="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-stone-800"
								>{options.columns}</span
							>
						</span>
						<input
							class="braille-range w-full"
							type="range"
							min="8"
							max="96"
							value={options.columns}
							oninput={(event) => updateNumberOption('columns', event.currentTarget.value)}
						/>
					</label>
					<label class="block">
						<span class="mb-2 flex items-center justify-between text-xs font-semibold">
							Rows
							<span
								class="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-stone-800"
								>{options.rows}</span
							>
						</span>
						<input
							class="braille-range w-full"
							type="range"
							min="4"
							max="48"
							value={options.rows}
							oninput={(event) => updateNumberOption('rows', event.currentTarget.value)}
						/>
					</label>
					{#if activeTab === 'upload'}
						<label class="col-span-2 block text-xs font-semibold">
							<span class="mb-1.5 block">Conversion mode</span>
							<select
								class="h-10 w-full rounded-lg border border-stone-200 bg-stone-50/70 px-3 text-sm transition focus:border-teal-600 focus:bg-white disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800 dark:focus:border-teal-500"
								bind:value={uploadMode}
								disabled={!uploadedAsset}
							>
								<option value="alpha">Transparency</option>
								<option value="luminance">Brightness (dark details)</option>
							</select>
						</label>
					{/if}
					<label class="block">
						<span class="mb-2 flex items-center justify-between text-xs font-semibold">
							Threshold
							<span
								class="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-stone-800"
								>{options.threshold}</span
							>
						</span>
						<input
							class="braille-range w-full"
							type="range"
							min="0"
							max="255"
							value={options.threshold}
							oninput={(event) => updateNumberOption('threshold', event.currentTarget.value)}
						/>
					</label>
					<label class="block">
						<span class="mb-2 flex items-center justify-between text-xs font-semibold">
							Padding
							<span
								class="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] tabular-nums dark:bg-stone-800"
								>{options.padding}</span
							>
						</span>
						<input
							class="braille-range w-full"
							type="range"
							min="0"
							max="48"
							value={options.padding}
							oninput={(event) => updateNumberOption('padding', event.currentTarget.value)}
						/>
					</label>
					<label class="col-span-2 block text-xs font-semibold">
						<span class="mb-1.5 block">Fit</span>
						<select
							class="h-10 w-full rounded-lg border border-stone-200 bg-stone-50/70 px-3 text-sm transition focus:border-teal-600 focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:focus:border-teal-500"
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

					<label
						class="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold"
					>
						<span>Invert</span>
						<span class="relative inline-flex items-center">
							<input
								type="checkbox"
								class="peer sr-only"
								checked={options.invert}
								onchange={(event) =>
									(options = { ...options, invert: event.currentTarget.checked })}
							/>
							<span
								class="h-5 w-9 rounded-full bg-stone-300 transition-colors peer-checked:bg-teal-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700 dark:bg-stone-700 dark:peer-checked:bg-teal-600"
							></span>
							<span
								class="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform peer-checked:translate-x-4"
							></span>
						</span>
					</label>

					<label
						class="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold"
					>
						<span>Trim whitespace</span>
						<span class="relative inline-flex items-center">
							<input
								type="checkbox"
								class="peer sr-only"
								checked={options.trimWhitespace}
								onchange={(event) =>
									(options = { ...options, trimWhitespace: event.currentTarget.checked })}
							/>
							<span
								class="h-5 w-9 rounded-full bg-stone-300 transition-colors peer-checked:bg-teal-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700 dark:bg-stone-700 dark:peer-checked:bg-teal-600"
							></span>
							<span
								class="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform peer-checked:translate-x-4"
							></span>
						</span>
					</label>
				</div>
			</section>

			<section
				class="rounded-xl border border-stone-200/90 bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
			>
				<h2
					class="mb-3.5 text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400"
				>
					Export
				</h2>
				<div class="grid grid-cols-2 gap-2">
					<button
						type="button"
						class="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-stone-900 px-2.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-stone-800 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
						disabled={busy || !result}
						onclick={() => result && copyText(result.text, 'Text')}
					>
						<svg
							class="h-3.5 w-3.5 shrink-0"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							aria-hidden="true"
						>
							<rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
							<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
						</svg>
						Copy text
					</button>
					<button
						type="button"
						class="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-stone-50/60 px-2.5 text-xs font-semibold transition hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800/60 dark:hover:bg-stone-800"
						disabled={busy || !result}
						onclick={downloadText}
					>
						<svg
							class="h-3.5 w-3.5 shrink-0"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							aria-hidden="true"
						>
							<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
							<polyline points="7 10 12 15 17 10" />
							<line x1="12" y1="15" x2="12" y2="3" />
						</svg>
						Download .txt
					</button>
					<button
						type="button"
						class="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-stone-50/60 px-2.5 text-xs font-semibold transition hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800/60 dark:hover:bg-stone-800"
						disabled={busy || !result}
						onclick={() => copyText(asTemplateString(), 'Template')}
					>
						Copy TS string
					</button>
					<button
						type="button"
						class="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-stone-200 bg-stone-50/60 px-2.5 text-xs font-semibold transition hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-stone-800/60 dark:hover:bg-stone-800"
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
