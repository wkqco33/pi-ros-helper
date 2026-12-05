// Topics whose name says they drive hardware. Keep entries specific: a read-only
// topic that is misclassified as actuation only costs a confirmation, but a
// missed actuation topic publishes to hardware without one.
const HIGH_RISK = [
  /(?:^|\/)cmd_vel(?:$|\/)/i,
  /actuator/i,
  /motor/i,
  /joint_commands/i,
  /joint_trajectory/i,
  /(?:^|\/)servo(?:_|$|\/)/i,
  /gripper/i,
  /_controller\/(?:commands|reference)/i,
  /emergency/i,
  /shutdown/i,
];
export function riskForTopic(topic: string): 'read' | 'actuation' {
  return isHighRiskTopic(topic) ? 'actuation' : 'read';
}
export function isHighRiskTopic(topic: string): boolean {
  return HIGH_RISK.some((pattern) => pattern.test(topic));
}
