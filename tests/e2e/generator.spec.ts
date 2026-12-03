import { expect, test } from '@playwright/test';

test('switches between light and dark mode and remembers the selection', async ({ page }) => {
	await page.goto('/');
	await page.evaluate(() => localStorage.setItem('theme', 'light'));
	await page.reload();
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	await page.getByRole('button', { name: 'Switch to dark mode' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('searches, generates, changes options and downloads text', async ({ page }) => {
	await page.goto('/');

	await page.getByPlaceholder('name or id').fill('svelte');
	await page
		.getByRole('button', { name: /svelte/i })
		.first()
		.click();
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	await page.getByText('Lucide').click();
	await page.getByPlaceholder('name or id').fill('terminal');
	await page
		.getByRole('button', { name: /terminal/i })
		.first()
		.click();
	await page.getByText('Trim whitespace').click();
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download .txt' }).click();
	await expect(await download).toBeTruthy();
});

test('uploads an SVG client-side', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();
	await page.getByRole('button', { name: 'Upload' }).click();
	await expect(page.locator('input[type="file"]')).toBeVisible();
	await page.locator('input[type="file"]').setInputFiles({
		name: 'square.svg',
		mimeType: 'image/svg+xml',
		buffer: Buffer.from(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="black"/></svg>'
		)
	});

	await expect(page.getByText('upload:square.svg').first()).toBeVisible();
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();
});

test('confirms copied exports with a toast', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
		origin: 'http://127.0.0.1:4173'
	});
	await page.goto('/');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	await page.getByRole('button', { name: 'Copy text' }).click();
	await expect(page.getByTestId('toast')).toContainText('Text copied');
	await expect(page.getByRole('status')).toContainText('Text copied');
});

test('uses brightness for raster uploads and blocks exports until the preview updates', async ({
	page
}) => {
	await page.goto('/');
	const output = page.getByTestId('braille-output');
	const copy = page.getByRole('button', { name: 'Copy text' });
	const download = page.getByRole('button', { name: 'Download .txt' });
	await expect(copy).toBeEnabled();

	await page.getByRole('button', { name: 'Upload' }).click();
	await expect(copy).toBeDisabled();
	await expect(output).toBeEmpty();

	const jpeg = await page.evaluate(() => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 80;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 80, 80);
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 40, 80);
		return canvas.toDataURL('image/jpeg').split(',')[1];
	});
	await page.locator('input[type="file"]').setInputFiles({
		name: 'contrast.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.from(jpeg, 'base64')
	});
	const mode = page.getByLabel('Conversion mode');
	await expect(mode).toHaveValue('luminance');
	await expect
		.poll(async () => (await output.textContent())?.split('\n')[0])
		.toBe('⣿'.repeat(20) + ' '.repeat(20));

	await page.evaluate(() => {
		const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
		Object.defineProperty(HTMLImageElement.prototype, 'src', {
			...descriptor,
			set(value: string) {
				document.addEventListener('resume-image', () => descriptor.set!.call(this, value), {
					once: true
				});
			}
		});
	});
	await mode.selectOption('alpha');
	await expect(copy).toBeDisabled();
	await expect(download).toBeDisabled();
	await expect(output).toBeEmpty();

	await page.evaluate(() => document.dispatchEvent(new Event('resume-image')));
	await expect.poll(async () => (await output.textContent())?.split('\n')[0]).toBe('⣿'.repeat(40));
	await expect(copy).toBeEnabled();
	await expect(download).toBeEnabled();
});

test('pastes an image via global Ctrl+V / paste event from any tab', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	await page.evaluate(async () => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 80;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 80, 80);
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 40, 80);

		const blob = await new Promise<Blob>((resolve) =>
			canvas.toBlob((b) => resolve(b!), 'image/png')
		);
		const file = new File([blob], 'screenshot.png', { type: 'image/png' });
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(file);

		const pasteEvent = new ClipboardEvent('paste', {
			bubbles: true,
			cancelable: true,
			clipboardData: dataTransfer
		});
		window.dispatchEvent(pasteEvent);
	});

	await expect(page.getByTestId('toast')).toContainText('Image pasted from clipboard');
	await expect(page.getByTestId('uploaded-asset-card')).toContainText('screenshot.png');
	await expect(page.getByLabel('Conversion mode')).toHaveValue('luminance');
	await expect
		.poll(async () => (await page.getByTestId('braille-output').textContent())?.split('\n')[0])
		.toBe('⣿'.repeat(20) + ' '.repeat(20));
});

test('pastes an image using the Paste image button', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
		origin: 'http://127.0.0.1:4173'
	});
	await page.goto('/');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();
	await page.getByRole('button', { name: 'Upload' }).click();

	await page.evaluate(async () => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 40;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, 40, 40);

		const blob = await new Promise<Blob>((resolve) =>
			canvas.toBlob((b) => resolve(b!), 'image/png')
		);
		await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
	});

	await page.getByRole('button', { name: 'Paste image' }).click();

	await expect(page.getByTestId('toast')).toContainText('Image pasted from clipboard');
	await expect(page.getByTestId('uploaded-asset-card')).toContainText('clipboard-image.png');
	await expect
		.poll(async () => (await page.getByTestId('braille-output').textContent())?.split('\n')[0])
		.toBe('⣿'.repeat(40));
});

test('supports drag-and-drop onto the upload zone and clearing the image', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();
	await page.getByRole('button', { name: 'Upload' }).click();

	const dropzone = page.getByRole('region', {
		name: 'Image upload and clipboard paste area'
	});

	await dropzone.evaluate((el) => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="black"/></svg>';
		const file = new File([svg], 'dropped-icon.svg', { type: 'image/svg+xml' });
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(file);
		el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
	});

	await expect(page.getByTestId('toast')).toContainText('Image loaded from drop');
	await expect(page.getByTestId('uploaded-asset-card')).toContainText('upload:dropped-icon.svg');
	await expect(page.getByLabel('Conversion mode')).toHaveValue('alpha');
	await expect(page.getByTestId('braille-output')).not.toBeEmpty();

	await page.getByRole('button', { name: 'Clear uploaded image' }).click();
	await expect(page.getByTestId('uploaded-asset-card')).toHaveCount(0);
	await expect(page.getByTestId('braille-output')).toBeEmpty();
});
