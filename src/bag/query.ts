import { runRosCommand } from '../core/ros-runner.ts';
import { assertRosStarted, RosUnavailableError } from '../core/ros-missing.ts';

export interface BagQuery {
  bagPath: string;
  topic?: string;
  storageId?: string;
  startNs?: number;
  endNs?: number;
  limit?: number;
  gapNanoseconds?: number;
}
export async function queryBag(
  cwd: string,
  helper: string,
  query: BagQuery,
  signal?: AbortSignal,
): Promise<unknown> {
  const run = await runRosCommand('python3', [helper], {
    cwd,
    signal,
    timeoutMs: 30000,
    maxBytes: 100_000,
    stdin: JSON.stringify(query),
  });
  assertRosStarted(run);
  if (run.code !== 0) {
    try {
      const err = JSON.parse(run.stderr) as { code?: string; error?: string };
      if (err.code === 'ROS_NOT_INSTALLED') throw new RosUnavailableError();
      if (err.error) throw new Error(err.error);
    } catch (parseErr) {
      if (parseErr instanceof RosUnavailableError) throw parseErr;
      if (parseErr instanceof Error && run.stderr.trim().startsWith('{')) throw parseErr;
    }
    throw new Error(run.stderr || 'rosbag query failed');
  }
  try {
    return JSON.parse(run.stdout);
  } catch {
    throw new Error('rosbag query returned invalid JSON');
  }
}
export { runRosCommand as runCommand };
