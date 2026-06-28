import type { IconAsset, IconSource } from '$lib/braille/generator';
import { getLucideIconAssets } from './lucide';
import { getMdiIconAssets } from './mdi';
import { getSimpleIconAssets } from './simple-icons';

export type CatalogTab = Exclude<IconSource, 'upload'>;

export const CATALOG_LABELS: Record<IconSource, string> = {
	'simple-icons': 'simple-icons',
	lucide: 'Lucide',
	mdi: 'MDI',
	upload: 'Upload'
};

export function getCatalogAssets(source: CatalogTab): IconAsset[] {
	if (source === 'simple-icons') return getSimpleIconAssets();
	if (source === 'mdi') return getMdiIconAssets();
	return getLucideIconAssets();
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
