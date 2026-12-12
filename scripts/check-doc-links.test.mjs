// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brokenLinks } from './check-doc-links.mjs';

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'doclinks-'));
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  return dir;
}

describe('brokenLinks', () => {
  it('passes a link to an existing file', () => {
    const dir = fixture({ 'a.md': '[b](b.md)', 'b.md': 'hi' });
    expect(brokenLinks([dir])).toEqual([]);
  });

  it('reports a missing target with its source file', () => {
    const dir = fixture({ 'a.md': '[x](gone.md)' });
    expect(brokenLinks([join(dir, 'a.md')])).toEqual([
      { file: join(dir, 'a.md'), target: 'gone.md' },
    ]);
  });

  it('ignores https, mailto and bare anchors', () => {
    const dir = fixture({
      'a.md': '[a](https://x.io/y) [b](http://x.io) [c](mailto:a@b.c) [d](#top)',
    });
    expect(brokenLinks([dir])).toEqual([]);
  });

  it('resolves file.md#section to file.md', () => {
    const dir = fixture({ 'sub/a.md': '[b](../b.md#sec) [c](../c.md#sec)', 'b.md': 'x' });
    const res = brokenLinks([dir]);
    expect(res.map((r) => r.target)).toEqual(['../c.md#sec']);
  });
});
