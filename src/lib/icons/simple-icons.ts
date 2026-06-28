import * as simpleIcons from 'simple-icons';
import { createSimpleIconSvg, createSvgIconAsset, type IconAsset } from '$lib/braille/generator';

interface SimpleIconData {
	title: string;
	path: string;
	slug: string;
	license?: {
		type?: string;
		url?: string;
	};
}

export function getSimpleIconAssets(): IconAsset[] {
	return Object.entries(simpleIcons)
		.filter(([key]) => key.startsWith('si'))
		.map(([, value]) => value as SimpleIconData)
		.filter((icon) => Boolean(icon.path))
		.map((icon) =>
			createSvgIconAsset({
				id: `simple-icons:${icon.slug}`,
				source: 'simple-icons',
				name: icon.title,
				svg: createSimpleIconSvg(icon.path, icon.title),
				licenseLabel: icon.license?.type
			})
		)
		.sort((a, b) => a.name.localeCompare(b.name));
}
