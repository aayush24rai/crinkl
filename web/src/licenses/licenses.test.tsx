import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import lockText from '../../package-lock.json?raw';
import { fakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import data from './licenses.generated.json';

afterEach(cleanup);

const HEADING = 'Open-source licenses';

describe('licenses page', () => {
  test('it loads signed out, without queries or redirect', async () => {
    const fake = fakeSupabase({ signedIn: false });
    renderWith(fake, '/licenses');
    expect(await screen.findByRole('heading', { level: 1, name: HEADING })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 1, name: HEADING })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Crinkl' }).getAttribute('href')).toBe('/clients');
    expect(fake.from).not.toHaveBeenCalled();
  });

  test('a signed-in user sees it inside the shell', async () => {
    renderWith(fakeSupabase(), '/licenses');
    expect(await screen.findByRole('heading', { level: 1, name: HEADING })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  test('Help links to it', async () => {
    renderWith(fakeSupabase({ signedIn: false }), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    const link = screen.getByRole('link', { name: 'Licenses' });
    expect(link.getAttribute('href')).toBe('/licenses');
    fireEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: HEADING })).toBeTruthy();
  });

  test('it lists the models, libheif and libde265, each with version and source', async () => {
    renderWith(fakeSupabase({ signedIn: false }), '/licenses');
    await screen.findByRole('heading', { level: 1, name: HEADING });
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toContain('PP-OCRv5 mobile text detection model (PaddleOCR) revision e6f4fa85f00e: Apache-2.0');
    expect(items).toContain(
      'English PP-OCRv5 mobile text recognition model and dictionary (PaddleOCR) revision 3fafbc3b5dcf: Apache-2.0',
    );
    expect(items).toContain('libheif (inside libheif-js) 1.23.5: LGPL-3.0');
    expect(items).toContain('libde265 (inside libheif-js) 1.0.15, as bundled in libheif-js 1.23.5: LGPL-3.0');
    // The LGPL parts link the source of the exact shipped version.
    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(href('libheif (inside libheif-js)')).toBe('https://github.com/strukturag/libheif/tree/v1.23.5');
    expect(href('libde265 (inside libheif-js)')).toBe('https://github.com/strukturag/libde265/tree/v1.0.15');
    expect(href('libheif-js')).toBe('https://github.com/catdad-experiments/libheif-js/tree/1.23.5');
    // onnxruntime's GitHub repository returned 404, so its packages link their npm pages.
    expect(href('onnxruntime-web')).toBe('https://www.npmjs.com/package/onnxruntime-web/v/1.31.1');
    expect(href('onnxruntime-common')).toBe('https://www.npmjs.com/package/onnxruntime-common/v/1.31.1');
    expect(screen.getAllByRole('listitem')).toHaveLength(data.components.length);
  });

  test('it lists what is compiled into the wasm files, with their notices', async () => {
    const view = renderWith(fakeSupabase({ signedIn: false }), '/licenses');
    await screen.findByRole('heading', { level: 1, name: HEADING });
    const items = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    const ortParts = ['abseil-cpp', 'Eigen', 'FlatBuffers (C++)', 'Microsoft GSL', 'MurmurHash3', 'nlohmann/json', 'ONNX'];
    for (const name of [...ortParts, 'Protocol Buffers (C++)', 'RE2', 'SafeInt']) {
      expect(items, name).toContainEqual(
        expect.stringContaining(`${name} (inside onnxruntime-web) as bundled in onnxruntime-web 1.31.1:`),
      );
    }
    for (const name of ['Emscripten runtime', 'LLVM libc++ and libc++abi', 'musl libc']) {
      const item = items.find((t) => t.startsWith(`${name} (inside onnxruntime-web and libheif-js)`));
      expect(item, name).toContain('exact version not confirmed');
    }
    const pres = [...view.container.querySelectorAll('pre')].map((p) => p.textContent ?? '');
    const has = (test: (t: string) => boolean) => pres.some(test);
    expect(has((t) => t.startsWith('THIRD PARTY SOFTWARE NOTICES AND INFORMATION') && t.includes('dcleblanc/SafeInt'))).toBe(
      true,
    );
    expect(has((t) => t.startsWith('Emscripten is available under 2 licenses'))).toBe(true);
    expect(has((t) => t.includes('---- LLVM Exceptions to the Apache 2.0 License ----'))).toBe(true);
    expect(has((t) => t.startsWith('musl as a whole is licensed under the following standard MIT license'))).toBe(true);
  });

  test('it lists the self-hosted font, Plus Jakarta Sans 2.7.1, with its OFL-1.1 text', async () => {
    const view = renderWith(fakeSupabase({ signedIn: false }), '/licenses');
    await screen.findByRole('heading', { level: 1, name: HEADING });
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toContain('Plus Jakarta Sans 2.7.1: OFL-1.1');
    expect(screen.getByRole('link', { name: 'Plus Jakarta Sans' }).getAttribute('href')).toBe(
      'https://github.com/tokotype/PlusJakartaSans/releases/tag/2.7.1',
    );
    const pres = [...view.container.querySelectorAll('pre')].map((p) => p.textContent ?? '');
    expect(
      pres.some((t) =>
        /^Copyright 2020 The Plus Jakarta Sans Project Authors[\s\S]*SIL OPEN FONT LICENSE Version 1\.1[\s\S]*OTHER DEALINGS IN THE FONT SOFTWARE\.\n$/.test(t),
      ),
    ).toBe(true);
  });

  test('it shows the full LGPL-3.0, GPL-3.0, Apache-2.0 and MIT texts', async () => {
    const view = renderWith(fakeSupabase({ signedIn: false }), '/licenses');
    await screen.findByRole('heading', { level: 1, name: HEADING });
    const pres = [...view.container.querySelectorAll('pre')].map((p) => p.textContent ?? '');
    const has = (re: RegExp) => pres.some((t) => re.test(t));
    // Each check spans the start and the end of the license, so a cut-short text fails.
    expect(has(/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3[\s\S]*Revised Versions of the GNU Lesser General/)).toBe(true);
    expect(has(/GNU GENERAL PUBLIC LICENSE\s+Version 3[\s\S]*END OF TERMS AND CONDITIONS/)).toBe(true);
    expect(has(/Apache License\s+Version 2\.0[\s\S]*END OF TERMS AND CONDITIONS/)).toBe(true);
    expect(has(/MIT License[\s\S]*Permission is hereby granted[\s\S]*OTHER DEALINGS IN THE\s+SOFTWARE/)).toBe(true);
  });
});

describe('licenses data', () => {
  test('the npm components are exactly the production packages in package-lock.json', () => {
    type Entry = { version: string; dev?: boolean; devOptional?: boolean; optional?: boolean };
    const lock = JSON.parse(lockText) as { packages: Record<string, Entry> };
    // Production: not dev, not dev-only-optional. No optional packages today, so none can be skipped.
    expect(Object.values(lock.packages).filter((e) => e.optional && !e.dev && !e.devOptional)).toEqual([]);
    const production = Object.entries(lock.packages)
      .filter(([path, entry]) => path && !entry.dev && !entry.devOptional)
      .map(([path, entry]) => `${path.replace(/^.*node_modules\//, '')}@${entry.version}`)
      .sort();
    const npm = data.components
      .filter((c) => !('extra' in c))
      .map((c) => `${c.name}@${c.version}`)
      .sort();
    expect(npm).toEqual(production);
    expect(npm.length).toBeGreaterThan(30);
    expect(data.components.filter((c) => 'extra' in c)).toHaveLength(18);
  });

  test('every component has a license, an https source and a non-empty text', () => {
    const texts: Record<string, string> = data.texts;
    for (const c of data.components) {
      expect(c.license, c.name).toMatch(/\S/);
      expect(c.source, c.name).toMatch(/^https:\/\/(github\.com|gitlab\.com|huggingface\.co|www\.npmjs\.com|musl\.libc\.org)(\/|$)/);
      expect(texts[c.text]?.length ?? 0, c.name).toBeGreaterThan(500);
    }
  });
});
