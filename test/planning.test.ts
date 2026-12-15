import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseColconFailure } from '../src/build/failure.ts';
import { selectTests } from '../src/build/selection.ts';
import { planDependencies } from '../src/package/dependency-plan.ts';

test('diagnoses the first actionable compiler failure and suggests a focused build', () => {
  const diagnosis = diagnoseColconFailure(
    `\n-- Configuring incomplete\n--- stderr: demo_pkg\n/home/ws/src/demo_pkg/src/node.cpp:12:10: fatal error: rclcpp/rclcpp.hpp: No such file or directory\nmake: *** [all] Error 2\n`,
  );
  assert.equal(diagnosis.kind, 'compiler');
  assert.equal(diagnosis.package, 'demo_pkg');
  assert.match(diagnosis.message, /rclcpp/);
  assert.ok(diagnosis.suggestions.some((item) => /dependency|package/i.test(item)));
});

test('diagnosis falls back to the package path when no colcon stderr marker is present', () => {
  const diagnosis = diagnoseColconFailure(
    'src/other_pkg/CMakeLists.txt:10 (add_library): CMake Error: bad target\n',
  );
  assert.equal(diagnosis.kind, 'cmake');
  assert.equal(diagnosis.package, 'other_pkg');
});

test('selects related tests from changed source paths without requiring ROS', () => {
  const selected = selectTests(
    ['src/topic_stream.cpp', 'test/test_topic_cancellation.cpp'],
    ['test_topic_cancellation', 'test_streaming_reliability', 'test_tf'],
  );
  assert.deepEqual(selected, ['test_topic_cancellation', 'test_streaming_reliability']);
});

test('plans manifest and CMake dependency changes from includes and declared dependencies', () => {
  const plan = planDependencies({
    packageName: 'demo_pkg',
    packageXml: '<package><depend>rclcpp</depend></package>',
    source: '#include <rclcpp/rclcpp.hpp>\n#include <rclcpp_action/rclcpp_action.hpp>',
    build: 'find_package(rclcpp REQUIRED)\nfind_package(demo_pkg REQUIRED)',
  });
  assert.deepEqual(plan.missing, ['rclcpp_action']);
  assert.ok(plan.actions.some((action) => /package.xml/.test(action)));
});

test('dependency planning accepts buildtool_depend and ignores the package itself', () => {
  const plan = planDependencies({
    packageName: 'demo_pkg',
    packageXml:
      '<package><buildtool_depend>ament_cmake_gtest</buildtool_depend><build_export_depend>geometry_msgs</build_export_depend></package>',
    source: '#include <geometry_msgs/geometry_msgs.hpp>',
    build:
      'find_package(ament_cmake_gtest REQUIRED)\nfind_package(rosidl_default_generators REQUIRED)\nfind_package(geometry_msgs REQUIRED)',
  });
  assert.deepEqual(plan.declared, ['ament_cmake_gtest', 'geometry_msgs']);
  assert.deepEqual(plan.missing, ['rosidl_default_generators']);
});
