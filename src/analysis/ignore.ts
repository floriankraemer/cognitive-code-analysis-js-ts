import type { Node } from '@babel/types';

const IGNORE_ANNOTATION = '@cca-ignore';

export function hasIgnoreAnnotation(node: Node): boolean {
  return node.leadingComments?.some(({ value }) => value.includes(IGNORE_ANNOTATION)) ?? false;
}
