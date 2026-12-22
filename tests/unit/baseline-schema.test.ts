import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { createBaseline } from '../../src/baseline/baseline.ts';
import { isBaseline } from '../../src/baseline/validate.ts';
import { defaultConfig } from '../../src/config.ts';
import { repository } from '../support/e2e.ts';
import { scored } from '../support/unit.ts';

interface Property {
  type?: string | string[];
  const?: string;
  pattern?: string;
  minimum?: number;
  minLength?: number;
}

interface ObjectSchema {
  required: string[];
  additionalProperties: boolean;
  properties: Record<string, Property>;
}

const schema = JSON.parse(
  readFileSync(join(repository, 'schemas/baseline.json'), 'utf8'),
) as ObjectSchema & { definitions: { metric: ObjectSchema } };

const valid = createBaseline([scored()], defaultConfig(), new Date('2026-03-04T05:06:07Z'));
const [row = {}] = valid.metrics;

const withRoot = (key: string, value: unknown) => ({ ...valid, [key]: value });
const withRow = (key: string, value: unknown) => ({
  ...valid,
  metrics: [{ ...row, [key]: value }],
});

/** Values that the schema forbids for a property. */
function forbidden({ type, minimum, minLength, pattern, const: constant }: Property): unknown[] {
  const values: unknown[] = [undefined];
  if (type !== undefined) {
    values.push(true);
  }
  if (minimum !== undefined) {
    values.push(minimum - 1);
  }
  if (type === 'integer') {
    values.push((minimum ?? 0) + 0.5);
  }
  if (minLength !== undefined || pattern !== undefined || constant !== undefined) {
    values.push('');
  }
  return values;
}

describe('schemas/baseline.json and the validator', () => {
  const objects = [
    { name: 'root', object: schema, sample: valid, change: withRoot },
    { name: 'metric', object: schema.definitions.metric, sample: row, change: withRow },
  ];
  for (const { name, object, sample, change } of objects) {
    const keys = Object.keys(object.properties);

    it(`name the same fields of the ${name}, all required`, () => {
      assert.deepEqual(keys.toSorted(), Object.keys(sample).toSorted());
      assert.deepEqual(object.required.toSorted(), keys.toSorted());
      assert.equal(object.additionalProperties, false);
      assert.equal(isBaseline(change('extra', 1)), false);
    });

    it(`agree on what each field of the ${name} rejects`, () => {
      for (const [key, property] of Object.entries(object.properties)) {
        for (const value of forbidden(property)) {
          assert.equal(isBaseline(change(key, value)), false, `${key} = ${String(value)}`);
        }
      }
    });
  }

  it('both accept null as the class only', () => {
    for (const [key, property] of Object.entries(schema.definitions.metric.properties)) {
      const nullable = Array.isArray(property.type) && property.type.includes('null');
      assert.equal(isBaseline(withRow(key, null)), nullable, key);
    }
  });
});
