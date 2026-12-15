import type { ResultInput } from 'pi-helper-core';
import { failure } from '../core/result.ts';
import { RosUnavailableError } from '../core/ros-missing.ts';

/** Convert a thrown runtime error into one envelope with a stable code. */
export function runtimeFailure(
  cwd: string,
  startedAt: number,
  error: unknown,
  fallbackCode: string,
  details: Partial<ResultInput> = {},
) {
  if (error instanceof RosUnavailableError)
    return failure(cwd, startedAt, error.message, 'ROS_NOT_INSTALLED', {
      ...details,
      suggestions: [
        {
          message:
            'Source /opt/ros/<distro>/setup.bash and retry, or if ROS 2 is not installed on this host, run the build/test in a ROS 2 container (e.g. condev-runner --stack ros2).',
          confidence: 'high',
        },
      ],
    });
  return failure(
    cwd,
    startedAt,
    error instanceof Error ? error.message : String(error),
    fallbackCode,
    details,
  );
}
