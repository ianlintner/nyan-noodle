// Checks that relative markdown links in docs point at files that exist.
// Usage: node scripts/check-doc-links.mjs <file-or-folder>...
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;
const EXTERNAL = /^(https?:|mailto:|#)/;

function markdownFiles(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const full = join(path, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

function scan(paths) {
  const links = [];
  for (const file of paths.flatMap((p) => markdownFiles(resolve(process.cwd(), p)))) {
    for (const match of readFileSync(file, 'utf8').matchAll(LINK)) {
      if (!EXTERNAL.test(match[1])) links.push({ file, target: match[1] });
    }
  }
  return links;
}

const exists = ({ file, target }) => existsSync(resolve(dirname(file), target.split('#')[0]));

export function brokenLinks(paths) {
  return scan(paths).filter((link) => !exists(link));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  const broken = brokenLinks(paths);
  console.info(`checked ${scan(paths).length} links`);
  for (const { file, target } of broken) console.error(`${file}: ${target}`);
  if (broken.length > 0) process.exit(1);
}
