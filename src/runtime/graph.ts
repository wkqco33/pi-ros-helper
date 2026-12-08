import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';

export interface GraphSnapshot {
  nodes: string[];
  topics: { name: string; types: string[] }[];
  services: string[];
  serviceTypes?: Record<string, string[]>;
  capturedAt: string;
  source: 'ros2-cli';
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export async function snapshotGraph(cwd: string, signal?: AbortSignal): Promise<GraphSnapshot> {
  const [nodes, topics, services] = await Promise.all([
    runRosCommand('ros2', ['node', 'list'], { cwd, signal, timeoutMs: 5000, maxBytes: 100_000 }),
    runRosCommand('ros2', ['topic', 'list', '-t'], {
      cwd,
      signal,
      timeoutMs: 5000,
      maxBytes: 100_000,
    }),
    runRosCommand('ros2', ['service', 'list', '-t'], {
      cwd,
      signal,
      timeoutMs: 5000,
      maxBytes: 100_000,
    }),
  ]);
  assertRosStarted(nodes, topics, services);
  const parsedTopics = lines(topics.stdout).map((line) => {
    const match = line.match(/^(\S+)\s+\[([^\]]+)\]/);
    return { name: match?.[1] ?? line, types: match?.[2]?.split(/,\s*/) ?? [] };
  });
  const serviceNames: string[] = [];
  const serviceTypes: Record<string, string[]> = {};
  for (const line of lines(services.stdout)) {
    const match = line.match(/^(\S+)\s+\[([^\]]+)\]/);
    const name = match?.[1] ?? line;
    serviceNames.push(name);
    if (match?.[2]) serviceTypes[name] = match[2].split(/,\s*/);
  }
  if (nodes.code !== 0 || topics.code !== 0 || services.code !== 0)
    throw new Error(
      topics.stderr || nodes.stderr || services.stderr || 'ROS graph snapshot is incomplete',
    );
  return {
    nodes: lines(nodes.stdout),
    topics: parsedTopics,
    services: serviceNames,
    ...(Object.keys(serviceTypes).length > 0 ? { serviceTypes } : {}),
    capturedAt: new Date().toISOString(),
    source: 'ros2-cli',
  };
}

export function diffGraphs(previous: GraphSnapshot, current: GraphSnapshot) {
  const added = (a: string[], b: string[]) => a.filter((item) => !b.includes(item));
  const removed = (a: string[], b: string[]) => b.filter((item) => !a.includes(item));
  const prevTopics = previous.topics.map((topic) => topic.name);
  const currentTopics = current.topics.map((topic) => topic.name);
  return {
    nodes: {
      added: added(current.nodes, previous.nodes),
      removed: removed(current.nodes, previous.nodes),
    },
    topics: {
      added: added(currentTopics, prevTopics),
      removed: removed(currentTopics, prevTopics),
    },
    services: {
      added: added(current.services, previous.services),
      removed: removed(current.services, previous.services),
    },
  };
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Validate a caller-supplied snapshot so a malformed one fails as bad input. */
export function parseGraphSnapshot(value: unknown, label = 'snapshot'): GraphSnapshot {
  const snap = value as Partial<GraphSnapshot> | null;
  const topicsOk =
    Array.isArray(snap?.topics) &&
    snap.topics.every(
      (topic) =>
        typeof topic?.name === 'string' &&
        (topic.types === undefined || isStringArray(topic.types)),
    );
  if (
    !snap ||
    typeof snap !== 'object' ||
    !isStringArray(snap.nodes) ||
    !topicsOk ||
    !isStringArray(snap.services)
  )
    throw new InvalidGraphSnapshotError(
      `Invalid ${label}: expected { nodes: string[], topics: { name: string }[], services: string[] }.`,
    );
  return snap as GraphSnapshot;
}

export class InvalidGraphSnapshotError extends Error {}
