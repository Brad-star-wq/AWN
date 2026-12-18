/**
 * Who may use the app: the email allowlist in OWNER_EMAILS (comma-separated).
 *
 * Supabase sign-ups are switched off, so this is a second lock on the same
 * door: even if an account somehow existed in Supabase Auth, it gets nowhere
 * unless its email is listed here. Before this, ANY signed-in Supabase user was
 * treated as the owner.
 *
 * No imports on purpose — this runs in the middleware (edge runtime) as well as
 * in Server Components and Server Actions.
 *
 * If OWNER_EMAILS is not set:
 *   • production  → nobody is allowed (fail closed; set the variable to get in)
 *   • development → any signed-in user is allowed, so a fresh clone still runs
 */
export function ownerEmails(): string[] {
  return (process.env.OWNER_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  const allowed = ownerEmails();
  if (allowed.length === 0) return process.env.NODE_ENV !== 'production';
  return !!email && allowed.includes(email.trim().toLowerCase());
}
