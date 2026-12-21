import { ApiRepository } from './apiRepository';
import { LocalRepository } from './localRepository';
import { SupabaseRepository } from './supabaseRepository';
import type { Repository } from './types';

export * from './types';
export { LocalRepository, seedState } from './localRepository';
export { ApiRepository } from './apiRepository';
export { SupabaseRepository } from './supabaseRepository';

/**
 * Env-based selection (no accounts needed by default):
 *  EXPO_PUBLIC_API_URL set        -> local backend server (server/)
 *  EXPO_PUBLIC_SUPABASE_URL set   -> Supabase (needs project + keys)
 *  otherwise                      -> LocalRepository (sample data + persistence)
 */
export function createRepository(env: Record<string, string | undefined> = process.env): Repository {
  if (env.EXPO_PUBLIC_API_URL) return new ApiRepository(env.EXPO_PUBLIC_API_URL);
  if (env.EXPO_PUBLIC_SUPABASE_URL && env.EXPO_PUBLIC_SUPABASE_ANON_KEY)
    return new SupabaseRepository(env.EXPO_PUBLIC_SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  return new LocalRepository();
}

export const repository: Repository = createRepository();
