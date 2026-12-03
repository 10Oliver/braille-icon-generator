export type IconSource = 'simple-icons' | 'lucide' | 'mdi' | 'upload';

export interface IconAsset {
	id: string;
	source: IconSource;
	name: string;
	svg?: string;
	file?: File;
	origin?: 'file' | 'clipboard' | 'drop';
	mimeType?: string;
	licenseLabel?: string;
}

export type BrailleMode = 'alpha' | 'luminance';

export interface BrailleOptions {
	mode?: BrailleMode;
	columns: number;
	rows: number;
	threshold: number;
	invert: boolean;
	fit: 'contain' | 'cover';
	padding: number;
	trimWhitespace: boolean;
}

export interface BrailleResult {
	text: string;
	widthPx: number;
	heightPx: number;
	columns: number;
	rows: number;
	source: IconAsset;
	options: BrailleOptions;
}

export const DEFAULT_BRAILLE_OPTIONS: BrailleOptions = {
	mode: 'alpha',
	columns: 40,
	rows: 20,
	threshold: 128,
	invert: false,
	fit: 'contain',
	padding: 0,
	trimWhitespace: false
};

const BRAILLE_BASE = 0x2800;

export async function generateBraille(
	source: IconAsset,
	options: Partial<BrailleOptions> = {}
): Promise<BrailleResult> {
	const resolvedOptions: BrailleOptions = {
		...DEFAULT_BRAILLE_OPTIONS,
		...options
	};

	const widthPx = resolvedOptions.columns * 2;
	const heightPx = resolvedOptions.rows * 4;
	const canvas = document.createElement('canvas');
	canvas.width = widthPx;
	canvas.height = heightPx;

	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) {
		throw new Error('Could not create 2D canvas context.');
	}

	ctx.clearRect(0, 0, widthPx, heightPx);

	const image = await loadSourceImage(source);
	drawFittedImage(ctx, image, widthPx, heightPx, resolvedOptions);

	const text = canvasToBraille(ctx, widthPx, heightPx, resolvedOptions);

	return {
		text,
		widthPx,
		heightPx,
		columns: resolvedOptions.columns,
		rows: resolvedOptions.rows,
		source,
		options: resolvedOptions
	};
}

export function canvasToBraille(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
	options: BrailleOptions = DEFAULT_BRAILLE_OPTIONS
): string {
	const imgData = ctx.getImageData(0, 0, width, height).data;
	const lines: string[] = [];

	for (let by = 0; by < Math.floor(height / 4); by++) {
		let row = '';

		for (let bx = 0; bx < Math.floor(width / 2); bx++) {
			let b = 0;

			const getPx = (x: number, y: number): boolean => {
				const px = bx * 2 + x;
				const py = by * 4 + y;
				if (px >= width || py >= height) return false;

				const offset = (py * width + px) * 4;
				const alpha = imgData[offset + 3];
				let intensity = alpha;
				if (options.mode === 'luminance') {
					const luminance =
						0.2126 * imgData[offset] + 0.7152 * imgData[offset + 1] + 0.0722 * imgData[offset + 2];
					// Measure darkness after compositing the pixel over white.
					intensity = ((255 - luminance) * alpha) / 255;
				}
				const filled = intensity > options.threshold;
				return options.invert ? !filled : filled;
			};

			if (getPx(0, 0)) b |= 1;
			if (getPx(0, 1)) b |= 2;
			if (getPx(0, 2)) b |= 4;
			if (getPx(1, 0)) b |= 8;
			if (getPx(1, 1)) b |= 16;
			if (getPx(1, 2)) b |= 32;
			if (getPx(0, 3)) b |= 64;
			if (getPx(1, 3)) b |= 128;

			row += b === 0 ? ' ' : String.fromCharCode(BRAILLE_BASE + b);
		}

		lines.push(row);
	}

	const output = lines.join('\n');
	return options.trimWhitespace ? trimBrailleWhitespace(output) : output;
}

export function createSvgIconAsset(input: {
	id: string;
	source: Exclude<IconSource, 'upload'>;
	name: string;
	svg: string;
	licenseLabel?: string;
}): IconAsset {
	return {
		id: input.id,
		source: input.source,
		name: input.name,
		svg: input.svg,
		licenseLabel: input.licenseLabel
	};
}

export function createSimpleIconSvg(path: string, title = 'icon'): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)}" viewBox="0 0 24 24"><path fill="black" d="${path}"/></svg>`;
}

export function createMdiSvg(path: string, title = 'icon'): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(title)}" viewBox="0 0 24 24"><path fill="black" d="${path}"/></svg>`;
}

export function createUploadedIconAsset(
	file: File,
	origin: IconAsset['origin'] = 'file'
): IconAsset {
	return {
		id: `upload:${file.name}`,
		source: 'upload',
		name: file.name,
		file,
		origin,
		mimeType: file.type || undefined
	};
}

async function loadSourceImage(source: IconAsset): Promise<HTMLImageElement> {
	if (source.svg) {
		return loadImageFromBlob(new Blob([source.svg], { type: 'image/svg+xml' }));
	}

	if (source.file) {
		return loadImageFromBlob(source.file);
	}

	throw new Error(`Icon asset "${source.id}" does not contain svg or file data.`);
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(blob);
		const image = new Image();

		image.onload = () => {
			URL.revokeObjectURL(url);
			resolve(image);
		};

		image.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Could not load image source.'));
		};

		image.src = url;
	});
}

function drawFittedImage(
	ctx: CanvasRenderingContext2D,
	image: HTMLImageElement,
	width: number,
	height: number,
	options: BrailleOptions
): void {
	const paddedWidth = Math.max(1, width - options.padding * 2);
	const paddedHeight = Math.max(1, height - options.padding * 2);
	const imageRatio = image.naturalWidth / image.naturalHeight;
	const targetRatio = paddedWidth / paddedHeight;

	let drawWidth = paddedWidth;
	let drawHeight = paddedHeight;

	if (options.fit === 'contain') {
		if (imageRatio > targetRatio) {
			drawHeight = paddedWidth / imageRatio;
		} else {
			drawWidth = paddedHeight * imageRatio;
		}
	} else if (imageRatio > targetRatio) {
		drawWidth = paddedHeight * imageRatio;
	} else {
		drawHeight = paddedWidth / imageRatio;
	}

	const dx = options.padding + (paddedWidth - drawWidth) / 2;
	const dy = options.padding + (paddedHeight - drawHeight) / 2;
	ctx.drawImage(image, dx, dy, drawWidth, drawHeight);
}

function trimBrailleWhitespace(text: string): string {
	const lines = text.split('\n');

	while (lines.length > 0 && lines[0].trim() === '') lines.shift();
	while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();

	const nonEmptyLines = lines.filter((line) => line.trim() !== '');
	const minIndent =
		nonEmptyLines.length === 0
			? 0
			: Math.min(...nonEmptyLines.map((line) => line.match(/^ */)?.[0].length ?? 0));

	return lines.map((line) => line.slice(minIndent).trimEnd()).join('\n');
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}
