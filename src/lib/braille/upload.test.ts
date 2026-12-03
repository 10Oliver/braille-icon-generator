import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	extractImageFromDataTransfer,
	formatFileSize,
	getImageFormatLabel,
	hasAnyFileInDataTransfer,
	isSupportedImageFile,
	isSvgFile,
	normalizeClipboardFile,
	readImageFromClipboard
} from './upload';

describe('upload and clipboard helpers', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('validates supported image files by MIME type and extension', () => {
		expect(isSupportedImageFile({ name: 'icon.svg', type: 'image/svg+xml' })).toBe(true);
		expect(isSupportedImageFile({ name: 'photo.png', type: 'image/png' })).toBe(true);
		expect(isSupportedImageFile({ name: 'photo.jpg', type: '' })).toBe(true);
		expect(isSupportedImageFile({ name: 'photo.webp', type: '' })).toBe(true);
		expect(isSupportedImageFile({ name: 'notes.txt', type: 'text/plain' })).toBe(false);
		expect(isSupportedImageFile({ name: 'doc.pdf', type: 'application/pdf' })).toBe(false);
	});

	it('detects SVG files accurately', () => {
		expect(isSvgFile({ name: 'logo.svg', type: '' })).toBe(true);
		expect(isSvgFile({ name: 'clipboard-image', type: 'image/svg+xml' })).toBe(true);
		expect(isSvgFile({ name: 'photo.png', type: 'image/png' })).toBe(false);
	});

	it('normalizes unnamed or generic clipboard blobs into named Files', () => {
		const blob = new Blob(['png-bytes'], { type: 'image/png' });
		const fromBlob = normalizeClipboardFile(blob, 'image/png');
		expect(fromBlob).toBeInstanceOf(File);
		expect(fromBlob.name).toBe('clipboard-image.png');
		expect(fromBlob.type).toBe('image/png');

		const genericFile = new File(['webp-bytes'], 'image.webp', { type: 'image/webp' });
		const normalizedGeneric = normalizeClipboardFile(genericFile, 'image/webp', 'image.webp');
		expect(normalizedGeneric.name).toBe('clipboard-image.webp');

		const customFile = new File(['svg'], 'brand-mark.svg', { type: 'image/svg+xml' });
		const preserved = normalizeClipboardFile(customFile, 'image/svg+xml', 'brand-mark.svg');
		expect(preserved).toBe(customFile);
	});

	it('extracts image files from DataTransfer files and items', async () => {
		const png = new File(['png'], 'screenshot.png', { type: 'image/png' });
		const fromFiles = await extractImageFromDataTransfer({
			files: [png],
			items: []
		} as unknown as DataTransfer);
		expect(fromFiles).toBe(png);

		const clipboardBlob = new File(['webp'], 'image.webp', { type: 'image/webp' });
		const fromItems = await extractImageFromDataTransfer({
			files: [],
			items: [
				{
					kind: 'file',
					type: 'image/webp',
					getAsFile: () => clipboardBlob
				}
			]
		} as unknown as DataTransfer);
		expect(fromItems?.name).toBe('clipboard-image.webp');
		expect(fromItems?.type).toBe('image/webp');

		const fromSvgString = await extractImageFromDataTransfer({
			files: [],
			items: [
				{
					kind: 'string',
					type: 'image/svg+xml',
					getAsString: (cb: (val: string) => void) => cb('<svg viewBox="0 0 24 24"></svg>')
				}
			]
		} as unknown as DataTransfer);
		expect(fromSvgString?.name).toBe('clipboard-image.svg');
		expect(fromSvgString?.type).toBe('image/svg+xml');
	});

	it('detects whether DataTransfer carries any file', () => {
		expect(hasAnyFileInDataTransfer(null)).toBe(false);
		expect(
			hasAnyFileInDataTransfer({
				files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })],
				items: []
			} as unknown as DataTransfer)
		).toBe(true);
		expect(
			hasAnyFileInDataTransfer({
				files: [],
				items: [{ kind: 'string', type: 'text/plain' }]
			} as unknown as DataTransfer)
		).toBe(false);
	});

	it('reads images and handles errors from navigator.clipboard.read()', async () => {
		vi.stubGlobal('navigator', {});
		const unavailable = await readImageFromClipboard();
		expect('error' in unavailable && unavailable.error).toContain('unavailable');

		const pngBlob = new Blob(['png'], { type: 'image/png' });
		vi.stubGlobal('navigator', {
			clipboard: {
				read: vi.fn().mockResolvedValue([
					{
						types: ['text/plain', 'image/png'],
						getType: vi.fn().mockResolvedValue(pngBlob)
					}
				])
			}
		});
		const success = await readImageFromClipboard();
		expect('file' in success && success.file.name).toBe('clipboard-image.png');

		vi.stubGlobal('navigator', {
			clipboard: {
				read: vi.fn().mockResolvedValue([
					{
						types: ['text/plain'],
						getType: vi.fn()
					}
				])
			}
		});
		const noImage = await readImageFromClipboard();
		expect('error' in noImage && noImage.error).toContain('No supported image');

		vi.stubGlobal('navigator', {
			clipboard: {
				read: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
			}
		});
		const denied = await readImageFromClipboard();
		expect('error' in denied && denied.error).toContain('permission denied');
	});

	it('formats image labels and file sizes', () => {
		expect(getImageFormatLabel({ name: 'a.svg', type: 'image/svg+xml' })).toBe('SVG');
		expect(getImageFormatLabel({ name: 'a.jpg', type: 'image/jpeg' })).toBe('JPEG');
		expect(formatFileSize(512)).toBe('512 B');
		expect(formatFileSize(2048)).toBe('2.0 KB');
		expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
	});
});
