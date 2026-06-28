import { createSvgIconAsset, type IconAsset } from '$lib/braille/generator';
import { LUCIDE_CATALOG } from './generated/lucide-catalog';

export function getLucideIconAssets(): IconAsset[] {
	return LUCIDE_CATALOG.map((icon) =>
		createSvgIconAsset({
			id: icon.id,
			source: 'lucide',
			name: icon.name,
			svg: icon.svg,
			licenseLabel: 'ISC'
		})
	);
}
