import 'server-only';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { isOwnerEmail } from '@/lib/owner';

/**
 * Gate for every protected read, Server Action, and page. Returns the
 * authenticated owner or redirects to `/login`. Being signed in is not enough:
 * the account's email must be on the OWNER_EMAILS allowlist (lib/owner.ts).
 * The middleware applies the same check and signs a non-owner out; this is the
 * guarantee at the point where data is actually read or changed.
 */
export async function requireOwner(): Promise<User> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  if (!isOwnerEmail(user.email)) redirect('/login?denied=1');
  return user;
}
