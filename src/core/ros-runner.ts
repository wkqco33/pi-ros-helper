import { runCommand, runSourcedCommand, type RunOptions, type RunResult } from './runner.ts';
import { discoverSetupFiles, ros2OnPath } from '../environment/discovery.ts';

/**
 * Execute a ROS 2 / colcon command, automatically sourcing discovered
 * `setup.bash` files when the current session environment is not yet sourced.
 * A bare `ROS_DISTRO` variable is not enough: the variable can be inherited by
 * a shell where `PATH` was never updated, so only skip sourcing when `ros2`
 * already resolves from `PATH`.
 * Arguments are passed via positional parameters (`"$@"`) with zero shell
 * interpolation.
 */
export async function runRosCommand(
  executable: string,
  args: string[],
  options: RunOptions,
): Promise<RunResult> {
  if (process.env.ROS_DISTRO && (await ros2OnPath())) {
    return runCommand(executable, args, options);
  }
  const setupFiles = await discoverSetupFiles(options.cwd);
  return runSourcedCommand(executable, args, setupFiles, options);
}
