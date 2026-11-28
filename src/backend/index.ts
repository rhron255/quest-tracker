import { isFirebaseConfigured } from '../firebase';
import { createDemoBackend } from './demo';
import type { Backend } from './types';

/** Demo mode when Firebase isn't configured yet, or when the URL has ?demo. */
export function wantsDemo(): boolean {
  return !isFirebaseConfigured || new URLSearchParams(window.location.search).has('demo');
}

export async function createBackend(): Promise<Backend> {
  if (wantsDemo()) return createDemoBackend();
  const { createFirebaseBackend } = await import('./firebase');
  return createFirebaseBackend();
}
