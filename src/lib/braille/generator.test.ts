import { describe, expect, it } from 'vitest';
import {
	DEFAULT_BRAILLE_OPTIONS,
	canvasToBraille,
	createMdiSvg,
	createSimpleIconSvg
} from './generator';
import { getLucideIconAssets } from '$lib/icons/lucide';
import { getMdiIconAssets } from '$lib/icons/mdi';
import { getSimpleIconAssets } from '$lib/icons/simple-icons';

function contextFromAlpha(width: number, height: number, filled: Array<[number, number, number]>) {
	const data = new Uint8ClampedArray(width * height * 4);

	for (const [x, y, alpha] of filled) {
		data[(y * width + x) * 4 + 3] = alpha;
	}

	return {
		getImageData: () => ({ data })
	} as unknown as CanvasRenderingContext2D;
}

describe('canvasToBraille', () => {
	it('maps a 2x4 block to Unicode Braille dot order', () => {
		const cases: Array<[[number, number], string]> = [
			[[0, 0], '\u2801'],
			[[0, 1], '\u2802'],
			[[0, 2], '\u2804'],
			[[1, 0], '\u2808'],
			[[1, 1], '\u2810'],
			[[1, 2], '\u2820'],
			[[0, 3], '\u2840'],
			[[1, 3], '\u2880']
		];

		for (const [[x, y], expected] of cases) {
			const ctx = contextFromAlpha(2, 4, [[x, y, 255]]);
			expect(canvasToBraille(ctx, 2, 4)).toBe(expected);
		}
	});

	it('returns the default 40x20 cell output for an 80x80 source buffer', () => {
		const ctx = contextFromAlpha(80, 80, []);
		const output = canvasToBraille(ctx, 80, 80, DEFAULT_BRAILLE_OPTIONS);
		const lines = output.split('\n');

		expect(lines).toHaveLength(20);
		expect(lines.every((line) => line.length === 40)).toBe(true);
	});

	it('applies threshold and invert options', () => {
		const dim = contextFromAlpha(2, 4, [
			[0, 0, 127],
			[1, 0, 255]
		]);
		const visible = contextFromAlpha(2, 4, [[0, 0, 128]]);

		expect(canvasToBraille(dim, 2, 4, { ...DEFAULT_BRAILLE_OPTIONS, threshold: 128 })).toBe(
			'\u2808'
		);
		expect(canvasToBraille(visible, 2, 4, { ...DEFAULT_BRAILLE_OPTIONS, threshold: 127 })).toBe(
			'\u2801'
		);
		expect(canvasToBraille(visible, 2, 4, { ...DEFAULT_BRAILLE_OPTIONS, invert: true })).toBe(
			'\u28ff'
		);
	});

	it('uses pixel brightness and transparency for luminance mode', () => {
		const data = new Uint8ClampedArray(2 * 4 * 4);
		data.set([
			0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 127, 0, 0, 0, 0, 255, 0, 0, 255, 0, 255, 0, 255
		]);
		const ctx = { getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D;

		expect(canvasToBraille(ctx, 2, 4)).toBe('\u282d');
		expect(canvasToBraille(ctx, 2, 4, { ...DEFAULT_BRAILLE_OPTIONS, mode: 'luminance' })).toBe(
			'\u2805'
		);
	});

	it('trims empty Braille rows and left indentation', () => {
		const ctx = contextFromAlpha(6, 12, [[4, 4, 255]]);

		expect(
			canvasToBraille(ctx, 6, 12, {
				...DEFAULT_BRAILLE_OPTIONS,
				trimWhitespace: true
			})
		).toBe('\u2801');
	});

	it('creates SVG wrappers for simple-icons and MDI paths', () => {
		expect(createSimpleIconSvg('M0 0h24v24H0z', 'Box')).toContain('viewBox="0 0 24 24"');
		expect(createMdiSvg('M0 0h24v24H0z', 'Box')).toContain('aria-label="Box"');
	});
});

describe('icon catalogs', () => {
	it('snapshots one simple-icons asset', () => {
		const [asset] = getSimpleIconAssets();
		expect(asset).toMatchObject({
			source: 'simple-icons',
			svg: expect.stringContaining('<svg')
		});
		expect(asset).toMatchSnapshot({
			svg: expect.any(String)
		});
	});

	it('snapshots one Lucide asset', () => {
		const [asset] = getLucideIconAssets();
		expect(asset).toMatchSnapshot();
	});

	it('snapshots one MDI asset', () => {
		const [asset] = getMdiIconAssets();
		expect(asset).toMatchObject({
			source: 'mdi',
			licenseLabel: 'Apache-2.0',
			svg: expect.stringContaining('<svg')
		});
		expect(asset).toMatchSnapshot({
			svg: expect.any(String)
		});
	});
});
