import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isOwnerEmail } from '@/lib/owner';

type CookieToSet = { name: string; value: string; options: CookieOptions };

/**
 * Refresh the Supabase session on every request and gate the dashboard.
 *
 * An unauthenticated request to any route except `/login` (and Next internals)
 * is redirected to `/login`. This is the outer guard; each Server Action also
 * re-checks via `requireOwner()`, so a stale page can never act unauthenticated.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isLogin = path === '/login';

  // Signed in, but not on the owner allowlist: end the session and send them to
  // the sign-in page. Done here (not only in requireOwner) because the
  // middleware is the one place that can clear the session cookies; otherwise a
  // non-owner would bounce between "/" and "/login" forever.
  if (user && !isOwnerEmail(user.email)) {
    await supabase.auth.signOut();
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '?denied=1';
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return isLogin && request.nextUrl.searchParams.has('denied') ? response : redirect;
  }

  if (!user && !isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  if (user && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  return response;
}
