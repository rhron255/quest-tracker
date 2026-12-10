import { readJsonl } from './read.js';
export function countEvents(path, type) {
  return readJsonl(path).filter((e) => e.type === type).length;
}
