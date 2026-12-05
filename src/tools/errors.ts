import { failure } from '../core/result.ts';
import { RosUnavailableError } from '../core/ros-missing.ts';

/** Convert a thrown runtime error into one envelope with a stable code. */
export function runtimeFailure(
  cwd: string,
  startedAt: number,
  error: unknown,
  fallbackCode: string,
) {
  if (error instanceof RosUnavailableError)
    return failure(cwd, startedAt, error.message, 'ROS_NOT_INSTALLED', {
      suggestions: [
        { message: 'Source /opt/ros/<distro>/setup.bash and retry.', confidence: 'high' },
      ],
    });
  return failure(
    cwd,
    startedAt,
    error instanceof Error ? error.message : String(error),
    fallbackCode,
  );
}
