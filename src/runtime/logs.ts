import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';

export interface LogSummary {
  lines: number;
  errors: string[];
  warnings: string[];
  /** Lines that name a failing test case, surfaced separately for triage. */
  testFailures: string[];
  repeated: { message: string; count: number }[];
  truncated: boolean;
}

export type LogSeverity = 'error' | 'warning';

const ROS_SEVERITY = /\[(FATAL|ERROR|WARN|WARNING|INFO|DEBUG)\]/i;
const MAX_LOG_BYTES = 8 * 1024 * 1024;
const MAX_LOG_LINES = 100_000;
const MAX_LINE_LENGTH = 2048;
const MAX_DISTINCT_LINES = 10_000;

/**
 * Test and build frameworks do not use ROS severity tags, so a log full of
 * `[  FAILED  ]` lines previously reported zero errors.
 */
const TEST_FAILURE_PATTERNS: RegExp[] = [
  /^\s*\d+\/\d+\s+Test\s+#\d+:.*\*\*\*Failed/i, // ctest progress line
  /^\s*\*\*\*Failed/i,
  /\[\s*FAILED\s*\]/i, // gtest
  /\bFAILED\b\s+\S+::\S+/, // pytest node id
  /^\s*CMake Error\b/i,
  /\bAssertionError\b/,
  /^\s*\d+\s+FAILED TEST\b/i,
  /\b[1-9]\d*\s+tests?\s+failed\b/i,
  /The following tests FAILED/i,
];

export function isTestFailureLine(line: string): boolean {
  return TEST_FAILURE_PATTERNS.some((pattern) => pattern.test(line));
}

/**
 * Classify a log line by its ROS severity tag first and fall back to keywords,
 * so a `[WARN]` line that merely mentions "error" is not reported as an error.
 */
export function classifyLogLine(line: string): LogSeverity | undefined {
  const tagged = ROS_SEVERITY.exec(line);
  if (tagged) {
    const level = tagged[1].toUpperCase();
    if (level === 'FATAL' || level === 'ERROR') return 'error';
    if (level === 'WARN' || level === 'WARNING') return 'warning';
    return undefined;
  }
  if (isTestFailureLine(line)) return 'error';
  if (/\b(error|fatal|critical)\b/i.test(line)) return 'error';
  if (/\bwarn(?:ing)?\b/i.test(line)) return 'warning';
  return undefined;
}

export async function analyzeLog(path: string, signal?: AbortSignal): Promise<LogSummary> {
  signal?.throwIfAborted();
  const summary: LogSummary = {
    lines: 0,
    errors: [],
    warnings: [],
    testFailures: [],
    repeated: [],
    truncated: false,
  };
  const counts = new Map<string, number>();
  let lineLimitReached = false;
  let lineTruncated = false;
  function consider(text: string) {
    const line = text.replace(/\r$/, '');
    if (!line) return;
    if (summary.lines === MAX_LOG_LINES) {
      lineLimitReached = true;
      summary.truncated = true;
      return;
    }
    summary.lines += 1;
    const severity = classifyLogLine(line);
    if (severity === 'error' && summary.errors.length < 50) summary.errors.push(line);
    if (severity === 'warning' && summary.warnings.length < 50) summary.warnings.push(line);
    if (summary.testFailures.length < 20 && isTestFailureLine(line))
      summary.testFailures.push(line);
    if (lineTruncated) return;
    const normalized = line
      .replace(/\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?/, '<timestamp>')
      .trim();
    const previous = counts.get(normalized);
    if (previous !== undefined || counts.size < MAX_DISTINCT_LINES) {
      counts.set(normalized, (previous ?? 0) + 1);
    } else {
      summary.truncated = true;
    }
  }

  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new Error('Expected a regular log file.');
    const buffer = Buffer.alloc(64 * 1024);
    const decoder = new StringDecoder('utf8');
    let position = 0;
    let pending = '';
    function append(fragment: string) {
      const remaining = MAX_LINE_LENGTH - pending.length;
      pending += fragment.slice(0, remaining);
      lineTruncated ||= fragment.length > remaining;
      summary.truncated ||= lineTruncated;
    }
    while (true) {
      signal?.throwIfAborted();
      const remaining = MAX_LOG_BYTES - position;
      const { bytesRead } = await file.read(
        buffer,
        0,
        Math.min(buffer.length, remaining + 1),
        position,
      );
      signal?.throwIfAborted();
      if (bytesRead === 0) {
        append(decoder.end());
        consider(pending);
        break;
      }
      const used = Math.min(bytesRead, remaining);
      position += used;
      const parts = decoder.write(buffer.subarray(0, used)).split('\n');
      const tail = parts.pop() ?? '';
      for (const part of parts) {
        append(part);
        consider(pending);
        pending = '';
        lineTruncated = false;
        if (lineLimitReached) break;
      }
      if (bytesRead > used || lineLimitReached) {
        summary.truncated = true;
        break;
      }
      append(tail);
    }
  } finally {
    await file.close();
  }

  summary.repeated = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([message, count]) => ({ message, count }));
  return summary;
}
