export { toolText as text } from 'pi-helper-core';

export function tailOutput(value: string, maxChars = 4000): string {
  if (value.length <= maxChars) return value;
  return `...[truncated ${value.length - maxChars} chars]...\n${value.slice(-maxChars)}`;
}
