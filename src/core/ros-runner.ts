import { runCommand, runSourcedCommand, type RunOptions, type RunResult } from './runner.ts';
import { discoverSetupFiles } from '../environment/discovery.ts';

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
  return runSourcedCommand(executable, args, setupFiles, options);
}
