import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted } from '../core/ros-missing.ts';

export interface TfReport {
  source: string;
  target: string;
  available: boolean;
  output: string;
  issues: string[];
}

export async function diagnoseTf(
  cwd: string,
  source: string,
  target: string,
  signal?: AbortSignal,
  timeoutMs = 3000,
): Promise<TfReport> {
  const run = await runRosCommand('ros2', ['run', 'tf2_ros', 'tf2_echo', source, target], {
    cwd,
    signal,
    timeoutMs: Math.max(1000, Math.min(timeoutMs, 15_000)),
    maxBytes: 20_000,
  });
  assertRosStarted(run);
  const output = `${run.stdout}\n${run.stderr}`.trim();
  const parsed = parseTfEcho(output, run.timedOut);
  return { source, target, available: parsed.available, output, issues: parsed.issues };
}

/**
 * `tf2_echo` never exits on its own, so the bounded run ends by timeout kill
 * (code null) and logs to stderr. Availability therefore comes from the printed
 * transform, not from the exit code.
 */
export function parseTfEcho(output: string, timedOut = false) {
  const issues: string[] = [];
  const hasTransform = /Translation:\s*\[/i.test(output);
  // tf2_echo warns about missing frames while its buffer warms up and then prints
  // the transform, so a printed transform wins over an earlier warning.
  if (
    !hasTransform &&
    /frame does not exist|could not find|not available|Invalid frame/i.test(output)
  )
    issues.push('One or both frames are missing from the current TF tree.');
  if (/extrapolation/i.test(output))
    issues.push(
      'Timestamp extrapolation was reported; check clock synchronization and transform timestamps.',
    );
  if (!hasTransform && issues.length === 0 && timedOut)
    issues.push('No transform arrived before the timeout.');
  return { available: hasTransform, issues };
}
