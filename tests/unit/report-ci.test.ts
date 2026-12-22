import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseXml } from '../../src/coverage/xml.ts';
import { checkstyleReport } from '../../src/report/ci/checkstyle.ts';
import { violationMessage, violations } from '../../src/report/ci/common.ts';
import { githubActionsReport } from '../../src/report/ci/github-actions.ts';
import { gitlabReport } from '../../src/report/ci/gitlab.ts';
import { junitReport } from '../../src/report/ci/junit.ts';
import { sarifReport } from '../../src/report/ci/sarif.ts';
import type { CognitiveReporter } from '../../src/report/report.ts';
import type { ScoredMethod } from '../../src/types.ts';
import { all, attributes, classMethod, context } from '../support/report.ts';
import { scored } from '../support/unit.ts';

const HOSTILE = `<x a="1" b='2'>&]]>\n::error::%0A,:`;

const loud = classMethod('Order', 'total', { score: 1.2, line: 3, endLine: 9 });
const quiet = classMethod('Order', 'id', { score: 0.5, line: 11, endLine: 11 });
const free = scored({ method: 'parse', file: 'src/b.ts', score: 0.7, line: 2, endLine: 4 });

async function render(
  reporter: CognitiveReporter,
  methods: ScoredMethod[],
  scoreThreshold = 0.5,
): Promise<string> {
  return reporter(methods, context({ scoreThreshold }));
}

async function json(reporter: CognitiveReporter, methods: ScoredMethod[], threshold = 0.5) {
  return JSON.parse(await render(reporter, methods, threshold));
}

describe('violations', () => {
  it('words classes and functions, with coverage when known', () => {
    const { config } = context();
    assert.equal(
      violationMessage({ ...loud, score: 1.23456 }, config),
      'Method Order.total has cognitive complexity 1.235 (threshold: 0.5)',
    );
    assert.equal(
      violationMessage({ ...free, coverage: 2 / 3 }, config),
      'Function parse in src/b.ts has cognitive complexity 0.7 (threshold: 0.5), coverage 66.67%',
    );
  });

  const limits: [score: number, threshold: number, level: string | undefined, severity?: string][] =
    [
      [2, 2, undefined],
      [2.001, 2, 'warning', 'minor'],
      [2.999, 2, 'warning', 'minor'],
      [3, 2, 'warning', 'major'],
      [3.999, 2, 'warning', 'major'],
      [4, 2, 'error', 'critical'],
      [5.999, 2, 'error', 'critical'],
      [6, 2, 'error', 'blocker'],
      // Quotients that floating point puts just below the limit.
      [0.15, 0.1, 'warning', 'major'],
      [0.6, 0.2, 'error', 'blocker'],
      [0, 0, undefined],
      [0.001, 0, 'error', 'blocker'],
    ];
  for (const [score, scoreThreshold, level, severity] of limits) {
    it(`rates ${score} at threshold ${scoreThreshold} as ${level}/${severity}`, async () => {
      const methods = [{ ...loud, score }];
      const [found] = violations(methods, context({ scoreThreshold }).config);
      assert.equal(found?.level, level);
      const [issue] = await json(gitlabReport, methods, scoreThreshold);
      assert.equal(issue?.severity, severity);
    });
  }
});

describe('fingerprints', () => {
  const namesake = (line: number, score = 1) =>
    classMethod('A', 'm', { line, endLine: line, score });
  const prints = (methods: ScoredMethod[]) =>
    violations(methods, context().config).map(({ fingerprint }) => fingerprint);

  it('are SHA-256 digests that tell namesakes, scopes and files apart', () => {
    const found = prints([
      namesake(1),
      namesake(5),
      classMethod('B', 'm', { score: 1 }),
      classMethod('A', 'm', { score: 1, file: 'src/z.ts' }),
      scored({ method: 'm', score: 1 }),
    ]);
    assert.equal(new Set(found).size, 5);
    assert.ok(found.every((print) => /^[\da-f]{64}$/.test(print)));
  });

  it('stay when the lines move', () => {
    assert.deepEqual(prints([namesake(1), namesake(5)]), prints([namesake(40), namesake(90)]));
  });

  it('do not depend on the order of the methods', () => {
    const [first, second] = prints([namesake(1), namesake(5)]);
    assert.deepEqual(prints([namesake(5), namesake(1)]), [second, first]);
  });

  it('tell namesakes on one line apart by their end', () => {
    const short = namesake(1);
    const long = { ...namesake(1), endLine: 3 };
    assert.deepEqual(prints([long, short]), prints([short, long]).toReversed());
  });

  it('keep the second namesake when the first one is fixed', () => {
    const [, second] = prints([namesake(1), namesake(5)]);
    assert.deepEqual(prints([namesake(1, 0), namesake(5)]), [second]);
  });
});

describe('checkstyle', () => {
  it('groups the violations by file', async () => {
    const other = classMethod('Order', 'sum', { score: 0.6, line: 20 });
    const root = parseXml(await render(checkstyleReport, [loud, free, quiet, other]));
    assert.deepEqual([root.name, attributes(root)], ['checkstyle', { version: '8.0' }]);
    assert.deepEqual(
      root.children.map((file) => [
        attributes(file).name,
        file.children.map((error) => attributes(error).line),
      ]),
      [
        ['src/a.ts', ['3', '20']],
        ['src/b.ts', ['2']],
      ],
    );
    assert.deepEqual(attributes(all(root, 'error')[0]), {
      line: '3',
      column: '1',
      severity: 'error',
      message: 'Method Order.total has cognitive complexity 1.2 (threshold: 0.5)',
      source: 'CognitiveComplexity',
    });
  });

  it('is an empty document without violations', async () => {
    const root = parseXml(await render(checkstyleReport, [quiet]));
    assert.deepEqual([root.name, root.children], ['checkstyle', []]);
  });

  it('keeps hostile names inside their attributes', async () => {
    const method = scored({ method: HOSTILE, file: HOSTILE, score: 1 });
    const root = parseXml(await render(checkstyleReport, [method]));
    assert.equal(attributes(all(root, 'file')[0]).name, HOSTILE);
    assert.ok(attributes(all(root, 'error')[0]).message?.includes(HOSTILE));
    assert.equal(all(root, 'x').length, 0);
  });
});

describe('junit', () => {
  it('lists every function and fails those above the threshold', async () => {
    const root = parseXml(await render(junitReport, [loud, quiet, free]));
    const counts = { name: 'Cognitive Complexity', tests: '3', failures: '2', errors: '0' };
    assert.deepEqual([root.name, attributes(root)], ['testsuites', counts]);
    assert.deepEqual(all(root, 'testsuite').map(attributes), [counts]);
    assert.deepEqual(
      all(root, 'testcase').map((test) => [
        attributes(test),
        test.children.map((child) => child.name),
      ]),
      [
        [{ classname: 'Order', name: 'total', file: 'src/a.ts', time: '0' }, ['failure']],
        [{ classname: 'Order', name: 'id', file: 'src/a.ts', time: '0' }, []],
        [{ classname: 'src/b.ts', name: 'parse', file: 'src/b.ts', time: '0' }, ['failure']],
      ],
    );
    assert.deepEqual(attributes(all(root, 'failure')[0]), {
      message: 'Method Order.total has cognitive complexity 1.2 (threshold: 0.5)',
      type: 'CognitiveComplexity',
    });
  });

  it('is an empty suite without functions', async () => {
    const root = parseXml(await render(junitReport, []));
    assert.equal(attributes(root).tests, '0');
    assert.deepEqual(all(root, 'testcase'), []);
  });

  it('keeps hostile names inside their attributes', async () => {
    const root = parseXml(await render(junitReport, [classMethod(HOSTILE, HOSTILE, { score: 1 })]));
    const { classname, name } = attributes(all(root, 'testcase')[0]);
    assert.deepEqual([classname, name], [HOSTILE, HOSTILE]);
  });
});

describe('gitlab-codequality', () => {
  it('has the fields of the Code Quality format', async () => {
    const issues = await json(gitlabReport, [loud, quiet]);
    const [{ fingerprint, ...issue }] = issues;
    assert.equal(issues.length, 1);
    assert.match(fingerprint, /^[\da-f]{64}$/);
    assert.deepEqual(issue, {
      description: 'Method Order.total has cognitive complexity 1.2 (threshold: 0.5)',
      check_name: 'cognitive-complexity',
      severity: 'critical',
      location: { path: 'src/a.ts', lines: { begin: 3, end: 9 } },
    });
  });

  it('is an empty array without violations', async () => {
    assert.deepEqual(await json(gitlabReport, []), []);
  });
});

describe('github-actions', () => {
  it('writes one workflow command per violation', async () => {
    assert.equal(
      await render(githubActionsReport, [loud, quiet, free]),
      '::error file=src/a.ts,line=3,endLine=9,title=Cognitive complexity::' +
        'Method Order.total has cognitive complexity 1.2 (threshold: 0.5)\n' +
        '::warning file=src/b.ts,line=2,endLine=4,title=Cognitive complexity::' +
        'Function parse in src/b.ts has cognitive complexity 0.7 (threshold: 0.5)\n',
    );
  });

  it('is empty without violations', async () => {
    assert.equal(await render(githubActionsReport, [quiet]), '');
  });

  it('escapes properties and data so that a name cannot start a command', async () => {
    const hostile = { method: 'a%\r\n::stop', file: 'd:,%\n.ts', score: 0.7, line: 1, endLine: 1 };
    assert.equal(
      await render(githubActionsReport, [scored(hostile)]),
      '::warning file=d%3A%2C%25%0A.ts,line=1,endLine=1,title=Cognitive complexity::' +
        'Function a%25%0D%0A::stop in d:,%25%0A.ts has cognitive complexity 0.7 (threshold: 0.5)\n',
    );
  });
});

describe('sarif', () => {
  it('has the required properties of SARIF 2.1.0', async () => {
    const log = await json(sarifReport, [loud, quiet]);
    assert.equal(log.version, '2.1.0');
    assert.match(log.$schema, /sarif-2\.1\.0\.json$/);
    assert.equal(log.runs.length, 1);
    const [{ tool, results }] = log.runs;
    assert.equal(tool.driver.name, 'tscca');
    assert.equal(tool.driver.semanticVersion, '1.2.3');
    assert.deepEqual(
      tool.driver.rules.map((rule: { id: string }) => rule.id),
      ['cognitive-complexity'],
    );
    assert.ok(tool.driver.rules[0].shortDescription.text);
    const [{ partialFingerprints, ...result }] = results;
    assert.equal(results.length, 1);
    assert.match(partialFingerprints.primaryLocationLineHash, /^[\da-f]{64}$/);
    assert.deepEqual(result, {
      ruleId: 'cognitive-complexity',
      ruleIndex: 0,
      level: 'error',
      message: { text: 'Method Order.total has cognitive complexity 1.2 (threshold: 0.5)' },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: 'src/a.ts' },
            region: { startLine: 3, endLine: 9 },
          },
        },
      ],
    });
  });

  it('has an empty result list without violations', async () => {
    const log = await json(sarifReport, []);
    assert.deepEqual(log.runs[0].results, []);
  });

  const uris: [path: string, uri: string][] = [
    ['src/my file.ts', 'src/my%20file.ts'],
    ['a:b/c#d?.ts', 'a%3Ab/c%23d%3F.ts'],
    ['../up/100%.ts', '../up/100%25.ts'],
    ['ü/[id].tsx', '%C3%BC/%5Bid%5D.tsx'],
  ];
  for (const [file, uri] of uris) {
    it(`encodes the path ${file}`, async () => {
      const log = await json(sarifReport, [{ ...loud, file }]);
      const [location] = log.runs[0].results[0].locations;
      assert.equal(location.physicalLocation.artifactLocation.uri, uri);
      assert.equal(decodeURIComponent(uri), file);
    });
  }
});
