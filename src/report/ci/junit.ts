import type { Config, ScoredMethod } from '../../types.ts';
import type { CognitiveReporter } from '../report.ts';
import { isViolation, violationMessage } from './common.ts';
import { xmlDocument, xmlElement } from './xml.ts';

export const junitReport: CognitiveReporter = (methods, { config }) => {
  const suite = {
    name: 'Cognitive Complexity',
    tests: methods.length,
    failures: methods.filter((method) => isViolation(method, config)).length,
    errors: 0,
  };
  const testcases = methods.map((method) => testcase(method, config));
  return xmlDocument(xmlElement('testsuites', suite, [xmlElement('testsuite', suite, testcases)]));
};

function testcase(method: ScoredMethod, config: Config): string {
  const { scope, file } = method;
  const attributes = {
    classname: scope.kind === 'class' ? scope.name : file,
    name: method.method,
    file,
    time: 0,
  };
  if (!isViolation(method, config)) {
    return xmlElement('testcase', attributes);
  }
  const failure = xmlElement('failure', {
    message: violationMessage(method, config),
    type: 'CognitiveComplexity',
  });
  return xmlElement('testcase', attributes, [failure]);
}
