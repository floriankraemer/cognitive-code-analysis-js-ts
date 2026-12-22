import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import {
  order,
  repository,
  temporaryDirectory,
  temporaryRepository,
  tscca,
} from '../support/e2e.ts';

const read = (directory: string, file: string) => readFileSync(join(directory, file), 'utf8');

const configured = (customReporters: object) => JSON.stringify({ cognitive: { customReporters } });

const COMMANDS = [
  { command: 'analyse', key: 'cognitive' },
  { command: 'churn', key: 'churn' },
];

/** A repository whose configuration names `module` as the type "mine" of both commands. */
function project(t: TestContext, module: string, files: Record<string, string>): string {
  const mine = { mine: module };
  return temporaryRepository(t, {
    'src/order.ts': order.before,
    'config/tscca.json': configured({ cognitive: mine, churn: mine }),
    ...files,
  });
}

function report(directory: string, command: string, type = 'mine') {
  const args = [command, 'src', '-c', 'config/tscca.json', '-r', type, '-f', 'out'];
  return tscca(args, directory);
}

describe('custom reporters', () => {
  const modules = [
    {
      name: 'reporter.mjs',
      code: 'export default (items) => items.map((item) => item.score).join();\n',
    },
    {
      name: 'reporter.ts',
      code: `interface Item { score: number }
export default async (items: readonly Item[]): Promise<string> =>
  items.map((item) => item.score).join();
`,
    },
  ];
  for (const { command } of COMMANDS) {
    for (const { name, code } of modules) {
      test(`${command} runs ${name}, found next to the configuration file`, (t) => {
        const directory = project(t, `./${name}`, {
          [`config/${name}`]: code,
          [name]: 'export default () => "the one of the current directory";\n',
        });

        const { status, stdout, stderr } = report(directory, command);

        assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
        assert.ok(stdout.endsWith('Report written to out\n'), stdout);
        assert.equal(read(directory, 'out'), '1.386');
      });
    }
  }

  test('it gets the configuration with the defaults, the version and the date', (t) => {
    const directory = project(t, './context.mjs', {
      'config/context.mjs': `export default (items, { config, version, createdAt }) =>
  [config.scoreThreshold, version, createdAt instanceof Date].join();
`,
    });
    const { version } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));

    report(directory, 'analyse');

    assert.equal(read(directory, 'out'), `0.5,${version},true`);
  });

  for (const type of ['json', 'mine']) {
    test(`a module is not loaded unless its type is asked for, here ${type}`, (t) => {
      const directory = temporaryDirectory(t, {
        'src/order.ts': order.before,
        'tscca.json': configured({ cognitive: { mine: './mine.mjs', other: './other.mjs' } }),
        'mine.mjs': 'export default () => "mine";\n',
        'other.mjs': 'throw new Error("loaded");\n',
      });

      const result = tscca(['analyse', 'src', '-r', type, '-f', 'out'], directory);

      assert.deepEqual({ status: result.status, stderr: result.stderr }, { status: 0, stderr: '' });
    });
  }

  const failures = [
    {
      title: 'a missing module',
      code: undefined,
      message: /cannot read the module .+mine\.mjs: no such file or directory\n$/,
    },
    {
      title: 'no default export',
      code: 'export const a = 1;\n',
      message: /mine\.mjs has no default export that is a function\.\n$/,
    },
    {
      title: 'a default export that is no function',
      code: 'export default "text";\n',
      message: /has no default export that is a function\.\n$/,
    },
    {
      title: 'a syntax error',
      code: 'export default (\n',
      message: /could not be loaded from .+mine\.mjs: SyntaxError: .+\n$/,
    },
    {
      title: 'an error while loading',
      code: 'throw new Error("boom");\n',
      message: /could not be loaded from .+mine\.mjs: boom\n$/,
    },
    {
      title: 'a thrown error',
      code: 'export default () => { throw new TypeError("boom"); };\n',
      message: /^Custom reporter "mine" failed: TypeError: boom\n$/,
    },
    {
      title: 'a rejected promise',
      code: 'export default async () => { throw new Error("boom"); };\n',
      message: /^Custom reporter "mine" failed: boom\n$/,
    },
    {
      title: 'a number as result',
      code: 'export default () => 1;\n',
      message: /^Custom reporter "mine" must return a string or a promise of one, not number\.\n$/,
    },
    {
      title: 'null as result',
      code: 'export default async () => null;\n',
      message: /not null\.\n$/,
    },
    { title: 'no result', code: 'export default () => {};\n', message: /not undefined\.\n$/ },
  ];
  for (const { command } of COMMANDS) {
    for (const { title, code, message } of failures) {
      test(`${command} fails with ${title} and keeps the old file`, (t) => {
        const directory = project(t, './mine.mjs', {
          out: 'old',
          ...(code !== undefined && { 'config/mine.mjs': code }),
        });

        const { status, stderr } = report(directory, command);

        assert.equal(status, 1);
        assert.match(stderr, message);
        assert.equal(read(directory, 'out'), 'old');
      });
    }
  }

  for (const { command, key } of COMMANDS) {
    test(`${command} rejects the name of a built-in type`, (t) => {
      const directory = temporaryDirectory(t, {
        'src/order.ts': order.before,
        'tscca.json': configured({ [key]: { json: './mine.mjs' } }),
      });

      const result = tscca([command, 'src', '-r', 'csv', '-f', 'out'], directory);

      const message = `Invalid config: "cognitive.customReporters.${key}.json" has the name of a built-in report type.\n`;
      assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
      assert.equal(existsSync(join(directory, 'out')), false);
    });

    test(`${command} lists its custom types for an unknown one`, (t) => {
      const directory = project(t, './mine.mjs', {});

      const { status, stderr } = report(directory, command, 'pdf');

      assert.equal(status, 1);
      assert.match(stderr, /^Unknown report type "pdf"\. Available types: json, .+, mine\n$/);
    });
  }
});

describe('the custom reporter of the README', () => {
  const readme = readFileSync(join(repository, 'README.md'), 'utf8');

  /** The first code block of the language after the text. */
  function block(after: string, language: string): string {
    const start = readme.indexOf(after);
    assert.notEqual(start, -1, `the README no longer says "${after}"`);
    const found = new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``).exec(readme.slice(start));
    assert.ok(found?.[1], `no ${language} block after "${after}"`);
    return found[1];
  }

  test('writes what the README shows', (t) => {
    const directory = temporaryDirectory(t, {
      'src/order.ts': block('For this file in `src/order.ts`', 'ts'),
      'tscca.json': block('## Custom reporters', 'json'),
      'tools/worst.ts': block('This is `tools/worst.ts`', 'ts'),
    });

    const args = ['analyse', 'src', '--report-type', 'worst', '--report-file', 'worst.txt'];
    const { status, stderr } = tscca(args, directory);

    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    assert.equal(read(directory, 'worst.txt'), block('`worst.txt` contains', 'txt'));
  });
});
