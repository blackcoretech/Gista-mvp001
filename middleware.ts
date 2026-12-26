import { safeInternalPath } from "@/lib/safe-redirect";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;

  // Most app routes are public or handle session state client-side. Avoid a
  // Supabase network round-trip on every navigation; only verify auth where
  // this middleware actually needs to make an access decision.
  if (pathname.startsWith("/gist/")) {
    const postId = pathname.split("/")[2];
    return NextResponse.redirect(new URL(`/post/${postId ?? ""}${request.nextUrl.search}`, request.url));
  }

  const protectedPaths = ["/create", "/profile", "/settings", "/notifications", "/saved", "/onboarding/profile", "/clips"];
  const needsAuthCheck =
    pathname === "/auth" ||
    protectedPaths.some((path) => pathname.startsWith(path)) ||
    pathname.startsWith("/post/");

  if (!needsAuthCheck) return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();

  if (!user && pathname.startsWith("/post/")) {
    const authUrl = new URL("/auth", request.url);
    authUrl.searchParams.set("returnTo", `${pathname}${request.nextUrl.search}${request.nextUrl.hash}`);
    return NextResponse.redirect(authUrl);
  }

  if (!user && pathname.startsWith("/clips")) {
    // Shared Clips links should authenticate first, then land on Home.
    return NextResponse.redirect(new URL("/auth", request.url));
  }

  if (!user && protectedPaths.some((path) => pathname.startsWith(path))) {
    const authUrl = new URL("/auth", request.url);
    authUrl.searchParams.set("returnTo", `${pathname}${request.nextUrl.search}${request.nextUrl.hash}`);
    return NextResponse.redirect(authUrl);
  }
  if (user && pathname === "/auth") {
    const returnTo = safeInternalPath(request.nextUrl.searchParams.get("returnTo"));
    return NextResponse.redirect(new URL(returnTo, request.url));
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
