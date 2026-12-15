import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';

export interface BagInfo {
  path: string;
  storageId?: string;
  duration?: string;
  messages?: number;
  topics: { name: string; type?: string; count?: number }[];
}

type BagTopic = BagInfo['topics'][number];

/**
 * `ros2 bag info` (Humble and Jazzy) prints one pipe-separated line per topic:
 * `Topic information: Topic: /a | Type: pkg/msg/T | Count: 3 | Serialization Format: cdr`
 * with continuation lines that start at `Topic:`.
 */
function pipeTopics(stdout: string): BagTopic[] {
  return [
    ...stdout.matchAll(/Topic:\s*(\S+)\s*\|\s*Type:\s*(\S+)(?:\s*\|\s*Count:\s*(\d+))?/g),
  ].map((m) => ({ name: m[1]!, type: m[2], count: m[3] ? Number(m[3]) : undefined }));
}

/** Older multi-line YAML-like layout, kept as a fallback. */
function blockTopics(stdout: string): BagTopic[] {
  return [
    ...stdout.matchAll(/^\s*-\s*Topic:\s*([^\n]+)\n\s*Type:\s*([^\n]+)(?:\n\s*Count:\s*(\d+))?/gim),
  ].map((m) => ({
    name: m[1]!.trim(),
    type: m[2]?.trim(),
    count: m[3] ? Number(m[3]) : undefined,
  }));
}

export function parseBagInfo(path: string, stdout: string): BagInfo {
  const piped = pipeTopics(stdout);
  const messages = stdout.match(/^\s*(?:Messages|Message count):\s*(\d+)/im)?.[1];
  return {
    path,
    storageId: stdout.match(/Storage id:\s*([^\n]+)/i)?.[1]?.trim(),
    duration: stdout.match(/Duration:\s*([^\n]+)/i)?.[1]?.trim(),
    // A bag with zero messages is a real value, not "unknown".
    messages: messages === undefined ? undefined : Number(messages),
    topics: piped.length ? piped : blockTopics(stdout),
  };
}

export async function inspectBag(
  cwd: string,
  path: string,
  signal?: AbortSignal,
): Promise<BagInfo> {
  const run = await runRosCommand('ros2', ['bag', 'info', path], {
    cwd,
    signal,
    timeoutMs: 15000,
    maxBytes: 50_000,
  });
  assertRosStarted(run);
  if (run.code !== 0) throw new Error(run.stderr || `Unable to inspect bag ${path}`);
  return parseBagInfo(path, run.stdout);
}
