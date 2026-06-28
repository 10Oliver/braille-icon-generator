import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const iconsDir = path.join(root, 'node_modules/lucide-static/icons');
const outputPath = path.join(root, 'src/lib/icons/generated/lucide-catalog.ts');

const files = (await readdir(iconsDir)).filter((file) => file.endsWith('.svg')).sort();

function titleFromSlug(slug) {
	return slug
		.split('-')
		.map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
		.join(' ');
}

function normalizeSvg(svg) {
	return svg
		.replace(/<!--[\s\S]*?-->\s*/g, '')
		.replace(/stroke="currentColor"/g, 'stroke="black"')
		.replace(/\s+/g, ' ')
		.trim();
}

const icons = await Promise.all(
	files.map(async (file) => {
		const slug = file.replace(/\.svg$/, '');
		const svg = normalizeSvg(await readFile(path.join(iconsDir, file), 'utf8'));

		return {
			id: `lucide:${slug}`,
			name: titleFromSlug(slug),
			svg
		};
	})
);

const source = `export interface LucideCatalogIcon {
\tid: string;
\tname: string;
\tsvg: string;
}

export const LUCIDE_CATALOG: LucideCatalogIcon[] = ${JSON.stringify(icons, null, '\t')};
`;

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, source);

console.log(`Generated ${icons.length} Lucide icons at ${path.relative(root, outputPath)}.`);
