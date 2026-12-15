export interface GraphShape {
  nodes: string[];
  topics: string[];
  services: string[];
}

export interface GraphAssertion {
  ok: boolean;
  missing: GraphShape;
  unexpected: GraphShape;
}

function difference(expected: string[], actual: string[]): string[] {
  return expected.filter((item) => !actual.includes(item));
}

/**
 * Resources every ROS 2 graph carries regardless of the application: the
 * logging/parameter topics and the per-node parameter services. `exact` mode
 * ignores them so they are not reported as unexpected.
 */
const INFRASTRUCTURE = [
  /^\/rosout$/,
  /^\/parameter_events$/,
  /\/(?:describe_parameters|get_parameter_types|get_parameters|list_parameters|set_parameters|set_parameters_atomically)$/,
  /\/get_type_description$/,
];
const isInfrastructure = (name: string): boolean => INFRASTRUCTURE.some((p) => p.test(name));

export type AssertMode = 'subset' | 'exact';

/**
 * `exact` fails on missing and unexpected resources (infrastructure excluded);
 * `subset` fails only when an expected resource is missing.
 */
export function assertGraph(
  expected: GraphShape,
  actual: GraphShape,
  mode: AssertMode = 'subset',
): GraphAssertion {
  const missing = {
    nodes: difference(expected.nodes, actual.nodes),
    topics: difference(expected.topics, actual.topics),
    services: difference(expected.services, actual.services),
  };
  const extra = (want: string[], have: string[]) =>
    mode === 'exact' ? difference(have, want).filter((name) => !isInfrastructure(name)) : [];
  const unexpected = {
    nodes: extra(expected.nodes, actual.nodes),
    topics: extra(expected.topics, actual.topics),
    services: extra(expected.services, actual.services),
  };
  return {
    ok:
      Object.values(missing).every((items) => items.length === 0) &&
      Object.values(unexpected).every((items) => items.length === 0),
    missing,
    unexpected,
  };
}
