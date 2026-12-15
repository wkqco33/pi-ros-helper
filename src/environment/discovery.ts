import { constants } from 'node:fs';
import { access, readdir, stat } from 'node:fs/promises';
import { delimiter, dirname, join, resolve } from 'node:path';
import { runCommand, runSourcedCommand } from '../core/runner.ts';

export interface RosEnvironment {
  distro?: string;
  autoSourced: boolean;
  rmwImplementation?: string;
  domainId?: string;
  localhostOnly?: string;
  setupFiles: string[];
  workspace?: string;
  ros2Available: boolean;
  rclpyAvailable: boolean;
  warnings: string[];
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve the workspace root from a directory. A colcon workspace exposes a
 * `src` directory, while a single-package repository keeps `package.xml` at its
 * root; both are valid roots for the build and inspection tools. A `src`-based
 * workspace above the current directory always wins, so running from inside
 * `<workspace>/src/<pkg>` still resolves to the workspace root.
 */
export async function findWorkspace(start: string): Promise<string | undefined> {
  let current = resolve(start);
  let packageRoot: string | undefined;
  while (true) {
    if (await isDirectory(join(current, 'src'))) return current;
    if (!packageRoot && (await isFile(join(current, 'package.xml')))) packageRoot = current;
    const parent = dirname(current);
    if (parent === current) return packageRoot;
    current = parent;
  }
}

const KNOWN_DISTRO_ORDER = ['jazzy', 'humble', 'iron', 'rolling', 'kilted'];

/** True when `ros2` is already executable from the current PATH. */
export async function ros2OnPath(): Promise<boolean> {
  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    if (!directory) continue;
    try {
      await access(join(directory, 'ros2'), constants.X_OK);
      return true;
    } catch {
      // Try the next PATH entry.
    }
  }
  return false;
}

async function findInstalledDistroSetup(): Promise<string | undefined> {
  if (!(await isDirectory('/opt/ros'))) return undefined;
  try {
    const entries = await readdir('/opt/ros');
    const sorted = [...entries].sort((a, b) => {
      const ia = KNOWN_DISTRO_ORDER.indexOf(a);
      const ib = KNOWN_DISTRO_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    for (const distro of sorted) {
      const candidate = `/opt/ros/${distro}/setup.bash`;
      if (await exists(candidate)) return candidate;
    }
  } catch {
    // Ignore unreadable /opt/ros directory.
  }
  return undefined;
}

export async function discoverSetupFiles(cwd: string): Promise<string[]> {
  const env = process.env;
  const setupFiles: string[] = [];
  if (env.ROS_DISTRO) {
    const distroSetup = `/opt/ros/${env.ROS_DISTRO}/setup.bash`;
    if (await exists(distroSetup)) setupFiles.push(distroSetup);
    else {
      const fallback = await findInstalledDistroSetup();
      if (fallback) setupFiles.push(fallback);
    }
  } else {
    const fallback = await findInstalledDistroSetup();
    if (fallback) setupFiles.push(fallback);
  }
  if (env.AMENT_PREFIX_PATH) {
    for (const prefix of env.AMENT_PREFIX_PATH.split(':')) {
      const candidate = join(prefix, 'setup.bash');
      if (await exists(candidate)) setupFiles.push(candidate);
    }
  }
  const workspace = await findWorkspace(cwd);
  if (workspace) {
    const candidate = join(workspace, 'install', 'setup.bash');
    if (await exists(candidate)) setupFiles.push(candidate);
  }
  return [...new Set(setupFiles)];
}

function inferDistroFromSetupFiles(setupFiles: string[]): string | undefined {
  for (const file of setupFiles) {
    const match = /^\/opt\/ros\/([^/]+)\/setup\.bash$/.exec(file);
    if (match) return match[1];
  }
  return undefined;
}

export async function detectEnvironment(cwd: string): Promise<RosEnvironment> {
  const env = process.env;
  const setupFiles = await discoverSetupFiles(cwd);
  const workspace = await findWorkspace(cwd);
  const sourcedInSession = Boolean(env.ROS_DISTRO) && (await ros2OnPath());
  const probe = (executable: string, args: string[]) =>
    sourcedInSession || setupFiles.length === 0
      ? runCommand(executable, args, { cwd, timeoutMs: 3000, maxBytes: 2048 })
      : runSourcedCommand(executable, args, setupFiles, { cwd, timeoutMs: 3000, maxBytes: 2048 });
  const [ros2, python] = await Promise.all([
    probe('ros2', ['--help']),
    probe('python3', ['-c', 'import rclpy']),
  ]);
  const autoSourced = !sourcedInSession && setupFiles.length > 0 && ros2.code === 0;
  const distro = env.ROS_DISTRO ?? inferDistroFromSetupFiles(setupFiles);
  const warnings: string[] = [];
  if (autoSourced) {
    warnings.push(
      env.ROS_DISTRO
        ? 'ROS_DISTRO is set but ros2 is not on PATH; auto-sourcing discovered ROS 2 setup files.'
        : 'ROS_DISTRO is not set in the current shell; auto-sourcing discovered ROS 2 setup files.',
    );
  } else if (!env.ROS_DISTRO) {
    warnings.push(
      'ROS_DISTRO is not set and no usable ROS 2 setup file was found; source /opt/ros/<distro>/setup.bash or use a container environment (e.g. condev-runner).',
    );
  }
  if (!workspace)
    warnings.push('No ROS 2 workspace or package was found from the current directory.');
  return {
    distro,
    autoSourced,
    rmwImplementation: env.RMW_IMPLEMENTATION,
    domainId: env.ROS_DOMAIN_ID,
    localhostOnly: env.RMW_LOCALHOST_ONLY,
    setupFiles: [...new Set(setupFiles)],
    workspace,
    ros2Available: ros2.code === 0,
    rclpyAvailable: python.code === 0,
    warnings,
  };
}

export async function listWorkspaceEntries(workspace: string): Promise<string[]> {
  try {
    return await readdir(join(workspace, 'src'));
  } catch {
    return [];
  }
}
