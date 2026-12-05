import { isSpawnFailure, type RunResult } from 'pi-helper-core';

/** `ros2` could not be started at all (not installed, or setup.bash not sourced). */
export class RosUnavailableError extends Error {
  constructor() {
    super('ros2 command is not available.');
    this.name = 'RosUnavailableError';
  }
}

/** Throw `RosUnavailableError` when any run failed to start the executable. */
export function assertRosStarted(...runs: RunResult[]): void {
  if (runs.some((run) => isSpawnFailure(run))) throw new RosUnavailableError();
}
