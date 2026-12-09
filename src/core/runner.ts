/**
 * The bounded subprocess runner now lives in `pi-helper-core`; this module
 * keeps the local import path so no call site has to change.
 */
import { runCommand, type RunOptions, type RunResult } from 'pi-helper-core';

export { isSpawnFailure, runCommand, type RunOptions, type RunResult } from 'pi-helper-core';

const SOURCE_AND_EXEC =
  'for f in "$@"; do if [ "$f" = "--" ]; then shift; break; fi; shift; source "$f" >/dev/null 2>&1; done; exec "$@"';

/**
 * Execute a command after sourcing the provided ROS 2 `setup.bash` files in a
 * clean subshell. Arguments are passed via positional parameters (`"$@"`) with
 * zero shell interpolation.
 */
export function runSourcedCommand(
  executable: string,
  args: string[],
  setupFiles: string[],
  options: RunOptions,
): Promise<RunResult> {
  if (setupFiles.length === 0) {
    return runCommand(executable, args, options);
  }
  return runCommand(
    'bash',
    ['-c', SOURCE_AND_EXEC, 'ros-wrapper', ...setupFiles, '--', executable, ...args],
    options,
  );
}
