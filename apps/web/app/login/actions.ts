'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isOwnerEmail } from '@/lib/owner';

export async function login(formData: FormData): Promise<{ error: string } | void> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) return { error: 'Enter your email and password.' };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };

  // A valid Supabase account that is not the shop owner's: end the session
  // immediately rather than letting it reach any page.
  if (!isOwnerEmail(data.user?.email)) {
    await supabase.auth.signOut();
    return { error: 'This account is not authorised for this shop.' };
  }

  redirect('/');
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
