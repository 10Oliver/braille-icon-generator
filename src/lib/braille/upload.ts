export const ACCEPTED_IMAGE_MIME_TYPES = [
	'image/svg+xml',
	'image/png',
	'image/jpeg',
	'image/webp'
] as const;

export const ACCEPTED_IMAGE_ACCEPT = ACCEPTED_IMAGE_MIME_TYPES.join(',');

const MIME_EXTENSION_MAP: Record<string, string> = {
	'image/svg+xml': 'svg',
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp'
};

const SUPPORTED_EXTENSIONS = new Set(['svg', 'png', 'jpg', 'jpeg', 'webp']);

const CLIPBOARD_READ_PRIORITY = ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'] as const;

export function getFileExtension(name: string): string {
	const match = /\.([a-z0-9]+)$/i.exec(name.trim());
	return match ? match[1].toLowerCase() : '';
}

export function isSupportedImageMime(mimeType: string): boolean {
	return (ACCEPTED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType.toLowerCase());
}

export function isSupportedImageFile(file: Pick<File, 'name' | 'type'>): boolean {
	if (file.type && isSupportedImageMime(file.type)) {
		return true;
	}
	return SUPPORTED_EXTENSIONS.has(getFileExtension(file.name));
}

export function isSvgFile(file: Pick<File, 'name' | 'type'>): boolean {
	return file.type.toLowerCase() === 'image/svg+xml' || getFileExtension(file.name) === 'svg';
}

export function normalizeClipboardFile(
	blob: Blob,
	mimeType = blob.type,
	originalName?: string
): File {
	const cleanMime = mimeType.toLowerCase();
	const ext = MIME_EXTENSION_MAP[cleanMime] || getFileExtension(originalName ?? '') || 'png';
	const trimmedName = originalName?.trim();
	const hasGenericOrEmptyName = !trimmedName || /^image(\.[a-z0-9]+)?$/i.test(trimmedName);
	const filename = hasGenericOrEmptyName ? `clipboard-image.${ext}` : trimmedName;
	const resolvedType =
		cleanMime || `image/${ext === 'jpg' ? 'jpeg' : ext === 'svg' ? 'svg+xml' : ext}`;

	if (blob instanceof File && blob.name === filename && blob.type === resolvedType) {
		return blob;
	}

	return new File([blob], filename, {
		type: resolvedType,
		lastModified: Date.now()
	});
}

export async function extractImageFromDataTransfer(
	dataTransfer: DataTransfer | null
): Promise<File | null> {
	if (!dataTransfer) return null;

	const files = Array.from(dataTransfer.files ?? []);
	for (const file of files) {
		if (isSupportedImageFile(file)) {
			return file;
		}
	}

	const items = Array.from(dataTransfer.items ?? []);
	for (const item of items) {
		if (item.kind === 'file' && item.type.toLowerCase().startsWith('image/')) {
			const file = item.getAsFile();
			if (file && isSupportedImageFile(file)) {
				return normalizeClipboardFile(file, file.type || item.type, file.name);
			}
		}

		if (item.kind === 'string' && item.type.toLowerCase() === 'image/svg+xml') {
			const svgContent = await new Promise<string>((resolve) => item.getAsString(resolve));
			if (svgContent.trim()) {
				return new File([svgContent], 'clipboard-image.svg', {
					type: 'image/svg+xml',
					lastModified: Date.now()
				});
			}
		}
	}

	return null;
}

export function hasAnyFileInDataTransfer(dataTransfer: DataTransfer | null): boolean {
	if (!dataTransfer) return false;
	if ((dataTransfer.files?.length ?? 0) > 0) return true;
	return Array.from(dataTransfer.items ?? []).some((item) => item.kind === 'file');
}

export async function readImageFromClipboard(): Promise<{ file: File } | { error: string }> {
	if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
		return {
			error: 'Clipboard image reading is unavailable here. Press Ctrl+V / Cmd+V instead.'
		};
	}

	try {
		const clipboardItems = await navigator.clipboard.read();
		for (const item of clipboardItems) {
			for (const mimeType of CLIPBOARD_READ_PRIORITY) {
				if (item.types.includes(mimeType)) {
					const blob = await item.getType(mimeType);
					return { file: normalizeClipboardFile(blob, mimeType) };
				}
			}
		}
		return { error: 'No supported image found in clipboard.' };
	} catch (cause) {
		if (cause instanceof DOMException && cause.name === 'NotAllowedError') {
			return {
				error: 'Clipboard permission denied. Allow access or press Ctrl+V / Cmd+V.'
			};
		}
		return {
			error: 'Could not read image from clipboard. Try pressing Ctrl+V / Cmd+V.'
		};
	}
}

export function getImageFormatLabel(file: Pick<File, 'name' | 'type'>): string {
	if (isSvgFile(file)) return 'SVG';
	const mime = file.type.toLowerCase();
	if (mime === 'image/png') return 'PNG';
	if (mime === 'image/jpeg') return 'JPEG';
	if (mime === 'image/webp') return 'WebP';
	const ext = getFileExtension(file.name).toUpperCase();
	return ext === 'JPG' ? 'JPEG' : ext || 'IMG';
}

export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
