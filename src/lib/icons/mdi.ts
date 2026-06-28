import * as mdi from '@mdi/js';
import { createMdiSvg, createSvgIconAsset, type IconAsset } from '$lib/braille/generator';

function titleFromMdiExport(exportName: string): string {
	return exportName
		.replace(/^mdi/, '')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.trim();
}

export function getMdiIconAssets(): IconAsset[] {
	return Object.entries(mdi)
		.filter(([, path]) => typeof path === 'string')
		.map(([exportName, path]) => {
			const name = titleFromMdiExport(exportName);

			return createSvgIconAsset({
				id: `mdi:${exportName}`,
				source: 'mdi',
				name,
				svg: createMdiSvg(path as string, name),
				licenseLabel: 'Apache-2.0'
			});
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}
