// Provenance audit for hand/hosted/generated stills under art-src/.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { relative, resolve, isAbsolute } from 'node:path';

const ROOT = 'art-src';
const FILE = `${ROOT}/provenance.jsonl`;
const METHODS = new Set(['comfyui', 'hosted', 'hand']);
const HEX64 = /^[0-9a-f]{64}$/;
const FIELDS = [
  'file',
  'method',
  'model',
  'seed',
  'prompt_sha256',
  'est_cost_usd',
  'sha256',
  'approved',
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function rowError(row, line) {
  if (typeof row !== 'object' || row === null || Array.isArray(row))
    return `${line}: row is not a JSON object`;
  const keys = Object.keys(row);
  if (keys.length !== FIELDS.length || FIELDS.some((f) => !keys.includes(f)))
    return `${line}: expected exactly ${FIELDS.join(', ')}`;
  if (typeof row.file !== 'string' || row.file === '') return `${line}: file must be a string`;
  if (!METHODS.has(row.method)) return `${line}: invalid method`;
  if (typeof row.model !== 'string') return `${line}: model must be a string`;
  if (!(row.seed === null || Number.isInteger(row.seed)))
    return `${line}: seed must be int or null`;
  if (!(row.prompt_sha256 === null || HEX64.test(row.prompt_sha256)))
    return `${line}: prompt_sha256 must be 64 hex or null`;
  if (typeof row.est_cost_usd !== 'number' || !Number.isFinite(row.est_cost_usd))
    return `${line}: est_cost_usd must be a number`;
  if (!HEX64.test(row.sha256)) return `${line}: sha256 must be 64 hex`;
  if (typeof row.approved !== 'boolean') return `${line}: approved must be a boolean`;
  return null;
}

/** @returns {string[]} provenance errors; empty when the audit is clean. */
export function checkProvenance() {
  const errors = [];
  const rootAbs = resolve(ROOT);
  if (!existsSync(FILE)) return [`${FILE}: missing provenance file`];
  const rows = [];
  const text = readFileSync(FILE, 'utf8');
  text.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      errors.push(`line ${i + 1}: invalid JSON`);
      return;
    }
    const problem = rowError(row, `line ${i + 1}`);
    if (problem) {
      errors.push(problem);
      return;
    }
    rows.push({ row, line: i + 1 });
  });

  for (const { row, line } of rows) {
    const path = resolve(process.cwd(), row.file);
    const rel = relative(rootAbs, path);
    if (isAbsolute(rel) || rel.startsWith('..')) {
      errors.push(`${line}: file is outside ${ROOT}: ${row.file}`);
      continue;
    }
    if (!existsSync(path) || !statSync(path).isFile()) {
      errors.push(`${line}: file is missing: ${row.file}`);
      continue;
    }
    if (sha256(readFileSync(path)) !== row.sha256)
      errors.push(`${line}: sha256 does not match ${row.file}`);
  }

  const stills = `${ROOT}/stills`;
  if (existsSync(stills)) {
    for (const name of readdirSync(stills)) {
      const rel = `${stills}/${name}`;
      if (!statSync(rel).isFile()) continue;
      const matching = rows.filter(({ row }) => row.file === rel);
      if (matching.length !== 1) {
        errors.push(`${rel}: expected exactly one provenance row, found ${matching.length}`);
        continue;
      }
      if (matching[0].row.sha256 !== sha256(readFileSync(rel)))
        errors.push(`${rel}: provenance sha256 does not match the file`);
    }
  }
  return errors;
}
