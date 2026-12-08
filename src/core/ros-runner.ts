import { runCommand, type RunOptions, type RunResult } from './runner.ts';
import { discoverSetupFiles } from '../environment/discovery.ts';

const SOURCE_AND_EXEC =
  'for f in "$@"; do if [ "$f" = "--" ]; then shift; break; fi; shift; source "$f" >/dev/null 2>&1; done; exec "$@"';

/**
 * Execute a ROS 2 / colcon command, automatically sourcing discovered
 * `setup.bash` files when the current session environment is not yet sourced.
 * Arguments are passed via positional parameters (`"$@"`) with zero shell
 * interpolation.
 */
export async function runRosCommand(
  executable: string,
  args: string[],
  options: RunOptions,
): Promise<RunResult> {
  if (process.env.ROS_DISTRO) {
    return runCommand(executable, args, options);
  }
  const setupFiles = await discoverSetupFiles(options.cwd);
  if (setupFiles.length === 0) {
    return runCommand(executable, args, options);
  }
  return runCommand(
    'bash',
    ['-c', SOURCE_AND_EXEC, 'ros-wrapper', ...setupFiles, '--', executable, ...args],
    options,
  );
}
