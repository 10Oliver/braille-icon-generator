import type { IconAsset, IconSource } from '$lib/braille/generator';

export type CatalogTab = Exclude<IconSource, 'upload'>;

export const CATALOG_LABELS: Record<IconSource, string> = {
	'simple-icons': 'simple-icons',
	lucide: 'Lucide',
	mdi: 'MDI',
	upload: 'Upload'
};

export async function getCatalogAssets(source: CatalogTab): Promise<IconAsset[]> {
	switch (source) {
		case 'simple-icons':
			return (await import('./simple-icons')).getSimpleIconAssets();
		case 'mdi':
			return (await import('./mdi')).getMdiIconAssets();
		case 'lucide':
			return (await import('./lucide')).getLucideIconAssets();
	}
}

export function filterAssets(assets: IconAsset[], query: string): IconAsset[] {
	const normalized = query.trim().toLowerCase();
	return normalized
		? assets.filter((asset) => `${asset.name} ${asset.id}`.toLowerCase().includes(normalized))
		: assets;
}

export function searchAssets(assets: IconAsset[], query: string, limit = 80): IconAsset[] {
	return filterAssets(assets, query).slice(0, limit);
}
