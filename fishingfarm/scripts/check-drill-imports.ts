import path from 'node:path';

// A drill must read like its behavior: it may see only the drill contract,
// the world's types, command IDs and results, and plain game data.
const sourceRoot = new URL('../src/', import.meta.url).pathname;
const drillsRoot = path.join(sourceRoot, 'modules/drills');
const allowedTargets = [
  'modules/drills/',
  'modules/world/world.types.ts',
  'modules/command-slot/command-result.ts',
  'shared/protocol/commands/',
  'shared/protocol/current-location.ts',
  'shared/protocol/expeditions.ts',
  'shared/protocol/goods-catalog.ts',
  'shared/protocol/location-buffs.ts',
  'shared/constants/time.ts',
];
const importPattern = /(?:import|export)[^'"]*from\s+'([^']+)'/gu;

const violations: string[] = [];
const glob = new Bun.Glob('**/*.ts');

for await (const file of glob.scan({ cwd: drillsRoot, onlyFiles: true })) {
  if (file.includes('__tests__/')) {
    continue;
  }

  const absolute = path.join(drillsRoot, file);
  const contents = await Bun.file(absolute).text();

  for (const match of contents.matchAll(importPattern)) {
    const specifier = match[1];

    if (!specifier.startsWith('.')) {
      violations.push(`src/modules/drills/${file}: ${specifier}`);
      continue;
    }

    const target = path
      .relative(sourceRoot, path.resolve(path.dirname(absolute), specifier))
      .replace(/\.js$/u, '.ts');

    if (!allowedTargets.some((allowed) => target.startsWith(allowed))) {
      violations.push(`src/modules/drills/${file}: ${specifier}`);
    }
  }
}

if (violations.length > 0) {
  console.error('Drills may import only the drill contract, world types,');
  console.error('command IDs and results, and plain game data:');
  for (const violation of violations.toSorted())
    console.error(`- ${violation}`);
  process.exit(1);
}
