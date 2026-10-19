import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const temporaryDirectories: string[] = [];
const projectRoot = path.resolve(import.meta.dir, '../../..');
const oxlintPath = path.join(projectRoot, 'node_modules/.bin/oxlint');
const pluginPath = path.join(projectRoot, 'lint-rules/no-magic-strings.js');

const lint = (source: string): { code: string; message: string }[] => {
  const directory = mkdtempSync(path.join(tmpdir(), 'no-magic-strings-'));
  temporaryDirectories.push(directory);
  const sourcePath = path.join(directory, 'sample.ts');
  const configPath = path.join(directory, '.oxlintrc.json');
  writeFileSync(sourcePath, source);
  writeFileSync(
    configPath,
    JSON.stringify({
      jsPlugins: [pluginPath],
      rules: { 'local/no-magic-strings': 'error' },
    }),
  );
  const result = Bun.spawnSync([
    oxlintPath,
    '--config',
    configPath,
    '--format',
    'json',
    sourcePath,
  ]);
  const report = JSON.parse(result.stdout.toString()) as {
    diagnostics: { code: string; message: string }[];
  };
  return report.diagnostics;
};

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

describe('local/no-magic-strings', () => {
  test('reports semantic runtime strings', () => {
    const diagnostics = lint(`
      declare const status: string;
      if (status === 'active') console.log(status);
    `);

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.code).toBe('local(no-magic-strings)');
  });

  test('allows constants and syntax-required strings', () => {
    const diagnostics = lint(`
      import type { Stats } from './stats.js';
      const ACTIVE_STATUSES = new Set(['active', 'ready']);
      enum State { Idle = 'idle' }
      declare const value: unknown;
      const isString = typeof value === 'string';
      console.info('Ready to process', { event: 'processor.ready' });
      export { ACTIVE_STATUSES, isString, State, type Stats };
    `);

    expect(diagnostics).toHaveLength(0);
  });

  test('allows drill step reasons', () => {
    const diagnostics = lint(`
      declare const command: (id: string, reason: string) => unknown;
      declare const wait: (reason: string) => unknown;
      declare const SAIL: string;
      export const loop = () => [command(SAIL, 'Go fishing'), wait('Rod cooldown')];
    `);

    expect(diagnostics).toHaveLength(0);
  });

  test('allows test configuration to disable the rule', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'no-magic-strings-'));
    temporaryDirectories.push(directory);
    const sourcePath = path.join(directory, 'sample.test.ts');
    const configPath = path.join(directory, '.oxlintrc.json');
    writeFileSync(sourcePath, `expect(status).toBe('active');`);
    writeFileSync(
      configPath,
      JSON.stringify({
        jsPlugins: [pluginPath],
        rules: { 'local/no-magic-strings': 'error' },
        overrides: [
          {
            files: ['*.test.ts'],
            rules: { 'local/no-magic-strings': 'off' },
          },
        ],
      }),
    );

    const result = Bun.spawnSync([
      oxlintPath,
      '--config',
      configPath,
      '--format',
      'json',
      sourcePath,
    ]);
    const report = JSON.parse(result.stdout.toString()) as {
      diagnostics: unknown[];
    };
    expect(report.diagnostics).toHaveLength(0);
  });
});
