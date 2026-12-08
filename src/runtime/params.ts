import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';
import { parse } from 'yaml';

export interface ParameterReport {
  node: string;
  parameters: Record<string, string>;
}

const SECRET_NAME = /password|secret|token|credential|(?:api|private)[_-]?key/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function redact(name: string, value: unknown): unknown {
  if (SECRET_NAME.test(name)) return '<redacted>';
  if (Array.isArray(value)) return value.map((item) => redact('', item));
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(key, item)]));
  }
  return value;
}

function parseParameters(stdout: string, node: string): Record<string, string> {
  try {
    const payload: unknown = parse(stdout, { schema: 'core', maxAliasCount: 0 });
    const nodePath = node.startsWith('/') ? node : `/${node}`;
    const entry = isRecord(payload) ? (payload[node] ?? payload[nodePath]) : undefined;
    if (isRecord(entry) && isRecord(entry.ros__parameters)) {
      return Object.fromEntries(
        Object.entries(entry.ros__parameters).map(([name, value]) => {
          const safe = redact(name, value);
          return [name, typeof safe === 'string' ? safe : JSON.stringify(safe)];
        }),
      );
    }
  } catch {
    // Parser errors can contain the source line, including parameter values.
  }
  throw new Error('The ROS parameter dump did not contain a valid parameter mapping.');
}

export async function inspectParameters(
  cwd: string,
  node: string,
  signal?: AbortSignal,
): Promise<ParameterReport> {
  const run = await runRosCommand('ros2', ['param', 'dump', node], {
    cwd,
    signal,
    timeoutMs: 10000,
    maxBytes: 50_000,
  }).catch(() => {
    throw new Error(
      signal?.aborted
        ? 'ROS parameter inspection was cancelled.'
        : 'Unable to start ROS parameter inspection.',
    );
  });
  if (run.cancelled) throw new Error('ROS parameter inspection was cancelled.');
  assertRosStarted(run);
  if (run.timedOut || run.stdioHeldOpen) throw new Error('ROS parameter inspection timed out.');
  if (run.truncated) throw new Error('The ROS parameter dump exceeded the output limit.');
  if (run.code !== 0)
    throw new Error(
      'ROS parameter inspection failed. Check that ROS 2 is available and the node is running.',
    );
  return { node, parameters: parseParameters(run.stdout, node) };
}

export function diffParameters(left: Record<string, string>, right: Record<string, string>) {
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  return keys.flatMap((key) =>
    left[key] === right[key]
      ? []
      : [
          {
            name: key,
            left: left[key],
            right: right[key],
            change:
              left[key] === undefined ? 'added' : right[key] === undefined ? 'removed' : 'changed',
          },
        ],
  );
}
