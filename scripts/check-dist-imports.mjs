// The server runs as native ESM, where a relative import must name a real file ("./s3.js", not
// "./s3"). tsc accepts the short form and the ts-node tests resolve it, but Node refuses it at
// startup. This reads the compiled output and fails the build when any relative import points at
// a file that does not exist.
import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist');
if (!existsSync(root)) {
  console.error(`check-dist-imports: ${root} does not exist. Run the build first.`);
  process.exit(2);
}

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (name.endsWith('.js')) files.push(full);
  }
})(root);

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*)\1/g;
const problems = [];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(SPECIFIER)) {
    const target = resolve(dirname(file), match[2]);
    if (!existsSync(target) || statSync(target).isDirectory()) {
      problems.push(`${file.slice(root.length + 1)}: "${match[2]}" is not a file Node can load (add the .js extension in the source)`);
    }
  }
}

if (problems.length > 0) {
  console.error(`check-dist-imports: ${problems.length} broken import(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-dist-imports: ${files.length} files, every relative import resolves.`);
