import { invoke } from '@forge/bridge';
import type { ResolverName, TraceGateResolverContract } from '../domain/contracts';

/**
 * Type-safe wrapper around `@forge/bridge`'s `invoke` using the shared
 * `TraceGateResolverContract` between frontend UI Kit 2 views and Forge resolvers.
 */
export async function callResolver<K extends ResolverName>(
  name: K,
  payload: TraceGateResolverContract[K]['req'],
): Promise<TraceGateResolverContract[K]['res']> {
  const result = await invoke<TraceGateResolverContract[K]['res']>(name, payload);
  if (result && typeof result === 'object' && 'body' in result && 'metadata' in result) {
    return (result as { body: TraceGateResolverContract[K]['res'] }).body;
  }
  return result as TraceGateResolverContract[K]['res'];
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim().length > 0) {
      return msg;
    }
  }
  return 'Unexpected error communicating with TraceGate backend.';
}
