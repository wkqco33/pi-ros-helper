# Changelog

All notable changes are documented here.

## [Unreleased]

## [0.5.0] - 2026-12-15

### Added

- `ros_interface_show`의 취소·타임아웃을 `COMMAND_CANCELLED`/`COMMAND_TIMEOUT`으로 구분합니다.
- QoS·TF·launch 검증과 no-ROS 오류 경로에 대한 fixture 테스트를 추가했습니다.

### Changed

- `ros_graph_assert`의 기본 `mode`를 문서 계약대로 `subset`으로 바꿨습니다.
- 미리보기 도구(`ros_interface_scaffold_preview`, `ros_package_scaffold` 미리보기, `ros_package_scaffold_preview`, `ros_scaffold_preview`)는 아무것도 실행/기록하지 않으므로 `ok: false`와 `PREVIEW_ONLY` 경고를 반환합니다.
- `classifyColconOutput`이 `--- stderr: <pkg>`/경로 문맥에서 `package`를 채우고, `planDependencies`가 `package.xml`의 `buildtool_depend`/`build_export_depend`를 인정하며 패키지 자신의 `find_package`를 무시합니다.
- `runRosCommand`는 `ROS_DISTRO`만으로 소싱을 건너뛰지 않고 `PATH`의 `ros2` 가용성을 확인하며, `discoverSetupFiles`는 지정 distro의 setup 파일이 없으면 `/opt/ros`의 다른 distro로 폴백합니다.
- `ros_scaffold_preview`는 식별자 형식의 노드 이름만 허용하고, ament_python 패키지 스캐폴드는 `setup.cfg`·`resource/<pkg>`·`package.xml` 설치 `data_files`를 포함합니다.
- `src/tools/runtime-inspect.ts`를 파라미터/그래프/로그 registrar 모듈로 분리했습니다.
- CI `ros-runtime` 잡이 ROS 컨테이너 안에서 `npm ci`와 `npm test`를 실행합니다.

### Fixed

- `ros_qos_check`가 Humble/Jazzy의 `History (Depth): KEEP_LAST (10)` 형식을 파싱해 history와 depth를 채웁니다.
- `ros_launch_validate`가 상대 경로와 공백이 포함된 include를 `resolve(dirname(path), include)`로 일관되게 검증합니다.
- `ros_bag_query`가 `metadata.yaml`에서 storage id를 추론하고(기본 `sqlite3`), 토픽/시간 필터를 적용해 `endNs` 이후에서 스캔을 중단합니다.
- 상태 변경/토픽 샘플/bag/launch/colcon 실행 도구가 `ros2`/`colcon` 시작 실패 시 `ROS_NOT_INSTALLED`를 반환합니다.
- `readTestResults`의 `packages` 선택자가 경로 탈출(`/`, `\\`, `..`, NUL)을 거부하고, staleness 검사가 `*_test`/`*_tests` 실행 파일을 인식합니다.
- 사용되지 않던 `riskForTopic` export를 제거했습니다.

## [0.4.2] - 2026-12-09

### Fixed

- `detectEnvironment`가 미소싱 셸에서도 `/opt/ros/<distro>/setup.bash`를 자동 소싱해 `ros2`/`rclpy` 가용성과 `distro`·`autoSourced` 상태를 정확히 판별하도록 수정했습니다.
- `test/ros-runtime.test.ts`가 `runRosCommand`를 사용해 미소싱 환경에서도 스킵 없이 ROS 2 런타임 테스트를 실행하도록 수정했습니다.

### Changed

- `ROS_NOT_INSTALLED` 진단 제안에 `/opt/ros/<distro>/setup.bash` 소싱과 함께 컨테이너 폴백(`condev-runner --stack ros2`) 안내를 추가했습니다.

## [0.4.1] - 2026-12-09

### Added

- `ros_interface_show`, `ros_param_set`, `ros_launch_execute` 도구를 추가했습니다.
- `ros_graph_snapshot`에서 `ros2 service list -t`를 사용해 서비스 타입(`serviceTypes`)을 함께 수집합니다.

### Changed

- 미소싱 세션에서도 탐지된 `setup.bash`를 안전하게 자동 소싱해 `ros2`/`colcon`을 실행합니다(`src/core/ros-runner.ts`).
- `ros_bag_inspect`/`ros_qos_check`의 중복 `raw` 필드를 제거하고 `ros_build`/`ros_test`/`ros_validation_bundle`의 출력 길이를 4,000자 tail로 제한했습니다.
- `/ros-status`에 RMW 구현체, `ROS_DOMAIN_ID`, 패키지 수를 표시합니다.

### Fixed

- `ros_bag_query`가 세션 `cwd` 대신 패키지 기준 `helpers/bag_query.py`를 사용하도록 수정하고 `storageId`/`startNs`/`endNs` 옵션 및 `ROS_NOT_INSTALLED` 오류 매핑을 추가했습니다.
- `classifyColconOutput`이 `"0 tests failed"`나 일반 `"Python"` 문구를 실패로 오분류하지 않도록 수정했습니다.

## [0.4.0] - 2026-12-05

### Fixed

- `ros_tf_diagnose`는 종료 코드 대신 `tf2_echo`가 출력한 변환(`Translation:`)으로 가용성을 판정합니다. 타임아웃 kill 후 `code`가 null이라 항상 unavailable로 보고하던 문제를 고쳤습니다.
- `ros_bag_inspect`는 실제 `ros2 bag info`의 파이프 구분 토픽 줄(`Topic: … | Type: … | Count: …`)과 `Messages:` 레이블을 읽습니다. 기존 YAML 형식은 대체 경로로 남깁니다. 메시지 수 0은 unknown이 아닌 0으로 보고합니다.
- `ros_test`/`ros_validation_bundle`은 `packages`로 선택한 `build/<pkg>`만, 이번 실행 중에 기록된 JUnit만 읽습니다. 결과가 없으면 `NO_FRESH_TEST_RESULTS` 경고를 냅니다.
- 런타임 도구는 `ros2`를 시작하지 못하면 `ROS_NOT_INSTALLED`와 `setup.bash` 소싱 제안을 반환합니다.
- `ros_graph_diff`/`ros_graph_assert`는 잘못된 스냅샷 입력을 `INVALID_ARGUMENT`로 거부합니다.

### Changed

- **출력 계약:** `ros_graph_assert`에 `mode`(`subset` 기본, `exact`)를 추가했습니다. `subset`은 누락만 실패로 보고하고, `exact`는 `/rosout`, `/parameter_events`, 파라미터 서비스를 제외하고 예상 밖 리소스도 실패로 봅니다. 서비스 누락·예상 밖 evidence를 추가했습니다.
- 확인창에 service request, action goal, publish message(최대 500자)를 표시하고, 고위험 토픽은 제목과 본문에 표시합니다.
- `ros_action_goal`에 `timeoutSeconds`(기본 15, 최대 120)를 추가했습니다. 타임아웃은 `ACTION_GOAL_TIMEOUT`과 "goal이 서버에서 계속 실행 중일 수 있음" 경고로 구분합니다.
- 상태 변경 도구 4종의 미리보기·확인·실행 흐름을 `src/tools/control-flow.ts`로 합쳤습니다. 미리보기·확인 동작은 같습니다. 단, 타임아웃·취소 시 오류 코드가 `LIFECYCLE_FAILED`/`SERVICE_CALL_FAILED`/`PUBLISH_FAILED` 대신 `COMMAND_TIMEOUT`/`COMMAND_CANCELLED`로 구분됩니다(`ok`는 그대로 false).

## [0.3.0] - 2026-12-05

### Added

- 상태를 바꾸는 도구(`ros_lifecycle_transition`, `ros_service_call`, `ros_action_goal`, `ros_topic_publish`, `ros_package_scaffold`)에 미리보기 우선·재시도 금지 `promptGuidelines`를 추가했습니다.
- `docs/tools.md` 생성(`npm run docs`)과 최신성 검사(`npm run docs:check`)를 `check`에 포함했습니다.

### Changed

- `pi-helper-core`를 `^0.1.7`로 올리고, 로컬에 복사돼 있던 Git 변경 수집 shim과 `text`/`messageOf`/`readTextIfExists`/버전 읽기 구현을 core에서 가져옵니다.
- 명령 미리보기(`ros_build`, `ros_test`, 제어 도구)는 아무것도 실행하지 않으므로 `ok: false`를 반환합니다.
- 위험 토픽 판정에 `joint_trajectory`, `servo`, `gripper`, `*_controller/commands|reference`를 추가했습니다.

## [0.2.0] - 2026-11-23

### Fixed

- `ros_param_inspect`는 YAML을 파싱해 중첩된 민감값도 가립니다. 민감값을 포함할 수 있는 원본 `raw` 필드를 제거했습니다.
- `ros_log_analyze`는 작업 디렉터리 기준으로 로그를 읽고 입력 크기와 행 길이를 제한합니다. 제한에 도달하면 `truncated`를 표시합니다.
- TDD 체크포인트와 테스트 선별에 staged·unstaged·untracked 파일을 반영하며, Git 조회가 실패하면 검증 근거 부족으로 처리합니다.

## [0.1.14] - 2026-09-21

### Fixed

- `ros_launch_analyze`/`ros_launch_validate` now extract the include path from `PythonLaunchDescriptionSource('…')` and the other `*LaunchDescriptionSource` wrappers. The common `IncludeLaunchDescription(PythonLaunchDescriptionSource('child.launch.py'))` nests the path one call deeper than `IncludeLaunchDescription('…')`, so it was reported as `includes: []` and a missing included launch file went undetected. A path computed with `PathJoinSubstitution`/`FindPackageShare` is still not a string literal and stays unextracted rather than being guessed.

## [0.1.13] - 2026-09-21

### Fixed

- `ros_build`, `ros_test`, `ros_validation_bundle`, `ros_environment`, and `ros_tdd_checkpoint` now accept an optional `path` and resolve the workspace / git repository from it instead of only from `ctx.cwd`. Without it, a workspace reached through `path` while the session ran elsewhere reported `WORKSPACE_NOT_FOUND` or discovered the wrong tree.

## [0.1.12] - 2026-09-21

### Changed

- Adopt `pi-helper-core` (`^0.1.1`) for the shared response envelope, bounded command runner, TDD checkpoint, and completion-evidence gate. `src/core/result.ts` and `src/core/runner.ts` are now thin shims and the gates supply only ROS signals and labels.
- **Breaking:** every tool response now carries `attention` (`true` when the caller must act), matching the other helpers. The unused `metadata.rosDistro` field is removed.

### Added

- `test/core-dependency.test.ts` pins the `pi-helper-core` dependency and the shared behaviours the ROS gates delegate to.

## [0.1.11] - 2026-09-20

### Changed

- Modularized `extensions/index.ts` by extracting all 34 tools into domain-specific modules under `src/tools/` and `src/commands/`.
- Created `src/tools/index.ts` central tool aggregator providing `registerAllTools` and individual module registrars for independent testing and reuse.

## [0.1.10] - 2026-09-20

### Fixed

- `ros_test`: Scope JUnit test result collection to specified `testTargets`, preventing unrelated test binary results from polluting the failure summary.

### Added

- `ros_validation_bundle`: Support `testTargets` parameter for focused CTest execution and target-scoped JUnit test result collection.

## [0.1.9] - 2026-09-20

### Improved

- `ros_test` accepts selected test targets and passes a safely escaped CTest filter for focused execution.
- Colcon diagnostics recognize common gtest matcher errors as test-tooling failures with more relevant suggestions.
- Dependency planning ignores generated/system/gtest/gRPC includes and package-local/ament build references to reduce false positives.

## [0.1.8] - 2026-09-20

### Added

- `ros_parameter_validate` compares declared parameter types with configuration values without mutating a running node.
- `ros_launch_validate` validates included files and static launch node discovery without starting nodes.
- `ros_graph_assert` checks expected versus actual nodes, topics, and services.
- `ros_tdd_checkpoint` and `ros_completion_evidence` provide conservative development and completion gates.
- Safety regression coverage for namespaced actuator topics, QoS semantics, and missing subprocesses.

### Fixed

- Runtime graph snapshots no longer report partial command results as a complete graph.
- TF diagnostics honor the requested bounded timeout.
- QoS diagnostics distinguish actual incompatibilities from harmless policy differences.

## [0.1.7] - 2026-09-20

### Added

- `ros_failure_diagnose` classifies the first actionable colcon/compiler/CMake/rosidl/test failure and returns bounded suggestions.
- `ros_test_select` selects likely focused test targets from changed paths without running ROS commands.
- `ros_dependency_plan` compares C++ includes and CMake references with package.xml and previews dependency actions without editing files.
- `ros_validation_bundle` previews or executes a bounded build-then-test sequence and returns one evidence-oriented result; previews are never reported as passes and stale artifacts fail the gate.
- Unit tests covering failure diagnosis, focused test selection, dependency planning, and validation gating.

## [0.1.6] - 2026-09-20

### Fixed

- `ros_test` no longer reports a stale pass silently. `colcon test` does not rebuild, so a run could succeed against a test binary that predates the current sources. The tool now compares the compiled test binaries under `build/` with source and build files, and raises a `STALE_TEST_ARTIFACTS` warning with `staleArtifacts` details when the sources are newer. Documentation and log changes do not trigger the warning, and Python-only workspaces without compiled test binaries are left alone.

### Added

- `detectStaleTestArtifacts`, a pure helper that reports the newest source and test binary when a compiled test binary is out of date.
- `ros_test` now states in its description and prompt guidelines that `ros_build` must run before `ros_test` after editing sources, and the bundled `ros2-development` skill lists the same rule in its investigation order.
- Regression tests for stale, fresh, Python-only, documentation-only, build-file, and build-tree staleness cases.

## [0.1.5] - 2026-09-20

### Fixed

- `ros_test` no longer labels every JUnit suite `AllTests`. It derives the test binary from the result file name, keeps the real `testsuite` name, and reports each failed case with its suite, test name, source file, and line so `ros_test` can name the failing assertion instead of returning only a generic CTest hint.
- `ros_log_analyze` classifies test and build framework failures (`ctest` `***Failed`, gtest `[  FAILED  ]`, pytest node ids, `CMake Error`, `AssertionError`, and `N tests failed`) as errors, and lists the failing test lines in a new `testFailures` field. A log full of gtest failures no longer reports zero errors.
- `ros_build` classifies generated `.cc` and `.c++` sources and location-only diagnostics (`file:line:col: error:`) as compiler failures.
- `ros_build` collapses repeated compiler warnings into the top offending file/message/flag sites with counts instead of returning the raw warning stream.

### Added

- `summarizeTestResults`, `summarizeBuildWarnings`, and structured `TestCaseFailure` records in the colcon analysis module.
- `ros_test` reports `testSummary` (suite, test, failure, and skipped totals) and a `failingTests` list.
- `ros_scaffold_preview` accepts `kind: "node"` and emits a node that declares a parameter and drives a timer for both C++ and Python.
- Regression tests for JUnit failure attribution, skipped totals, generated-source compiler classification, build warning grouping and capping, test framework log classification, the node scaffold, and extension tool registration.

## [0.1.4] - 2026-09-20

### Fixed

- `ros_workspace_inspect` now discovers a package whose `package.xml` sits at the workspace root, so single-package repositories no longer report zero packages.
- `findWorkspace` treats a directory containing `package.xml` as a workspace root in addition to one containing `src`.
- `ros_package_analyze` resolves an absolute path, a relative path, a `package.xml` file, or a package name, and no longer fails with `PACKAGE_NOT_FOUND` when the manifest is at the repository root.
- `ros_launch_analyze` detects Python `Node(...)` actions that span multiple lines and reads XML `<node>` attributes instead of relying on single-line matches.
- `ros_scaffold_preview` now emits real ROS 2 publisher and subscriber code; previously `kind` was accepted but ignored and both kinds produced an empty node.
- `ros_log_analyze` classifies a line by its ROS severity tag first, so a `[WARN]` line that merely mentions "error" is no longer counted as an error.
- `ros_param_diff` reports `ok: true` when the comparison succeeds; differences are returned as data rather than as a failure.
- `ros_interface_scaffold_preview` no longer copies the supplied fields into the result and feedback sections of an action definition.
- Tool metadata reports the real `package.json` version instead of a hardcoded `0.1.0`.

### Added

- Regression tests for single-package workspace discovery, path-based package resolution, multi-line and XML launch node detection, publisher/subscriber scaffold output, ROS severity classification, action interface sections, and tool version reporting.

## [0.1.3] - 2026-09-20

### Fixed

- `skills/ros2-development/SKILL.md` now declares the required `name` and `description` frontmatter, so pi loads the skill instead of warning `description is required` under `[Skill conflicts]`.

### Added

- Regression test asserting every bundled skill declares valid frontmatter that pi can load.

## [0.1.1] - 2026-09-20

### Added

- Unit-test coverage for graph diffing, parameter diffing, colcon classification, scaffold validation, and safety rules.
- Repository development guide in `AGENTS.md`.
- ROS interface scaffold preview for msg, srv, and action definitions.
- Prettier formatting checks.

### Changed

- Test command now runs TypeScript tests through `tsx`.
- CI now tests ROS 2 Humble and Jazzy container smoke cases.

## [0.1.0] - 2026-09-12

### Added

- ROS environment, workspace, package, build, and test diagnostics.
- ROS graph, QoS, TF, parameter, and log diagnostics.
- Launch and rosbag inspection/query tools.
- Confirmed topic, service, action, and lifecycle controls.
- Preview and safe-write ROS 2 package scaffolds.
