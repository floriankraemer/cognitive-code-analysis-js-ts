import assert from 'node:assert/strict';
import { describe, it, type TestContext } from 'node:test';

import { defaultConfig, loadConfig } from '../../src/config.ts';
import { serializeConfig } from '../../src/config-writer.ts';
import type { Config } from '../../src/types.ts';
import { tempDir } from '../support/unit.ts';

function reload(t: TestContext, config: Config): Config {
  const cwd = tempDir(t, { 'tscca.json': serializeConfig(config) });
  return loadConfig(undefined, cwd).config;
}

describe('serializeConfig', () => {
  it('round trips the defaults', (t) => {
    assert.deepEqual(reload(t, defaultConfig()), defaultConfig());
  });

  it('round trips changed settings', (t) => {
    const config = defaultConfig();
    config.scoreThreshold = 1.25;
    config.groupByClass = false;
    config.cache = { enabled: false, directory: 'build/cache' };
    config.metrics.ifCount = { threshold: 7, scale: 0.5, enabled: false };
    assert.deepEqual(reload(t, config), config);
  });

  it('writes patterns as strings that match the same texts', (t) => {
    const config = defaultConfig();
    config.excludeFilePatterns = [/^src\/gen\//u, /\.test\.ts$/u];
    // Valid only without the u flag, which the reload has to reproduce.
    config.excludePatterns = [/x{/];
    const reloaded = reload(t, config);
    assert.deepEqual(reloaded.excludeFilePatterns, config.excludeFilePatterns);
    assert.deepEqual(reloaded.excludePatterns, config.excludePatterns);
  });

  it('ends with a newline', () => {
    assert.ok(serializeConfig(defaultConfig()).endsWith('}\n'));
  });
});
