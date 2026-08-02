const sourceRoot = new URL('../src/', import.meta.url);
const allowedFiles = new Set(['infra/db/client.ts', 'infra/db/migrate.ts']);

const violations: string[] = [];
const glob = new Bun.Glob('**/*.ts');

for await (const path of glob.scan({
  cwd: sourceRoot.pathname,
  onlyFiles: true,
})) {
  if (
    path.includes('/__tests__/') ||
    path.startsWith('__tests__/') ||
    allowedFiles.has(path)
  ) {
    continue;
  }

  const contents = await Bun.file(new URL(path, sourceRoot)).text();
  if (contents.includes('$client')) violations.push(`src/${path}`);
}

if (violations.length > 0) {
  console.error(
    'Direct database client access is restricted to database infrastructure:',
  );
  for (const path of violations.toSorted()) console.error(`- ${path}`);
  process.exit(1);
}
