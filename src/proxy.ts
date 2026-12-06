import { NextResponse, type NextRequest } from "next/server";

// Same name as COOKIE in lib/data.ts; proxy code should not import app modules.
const COOKIE = "wg_token";
const YEAR = 60 * 60 * 24 * 365;

/** Renews the login cookie on every page visit, so people who use the app never get logged out. */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const token = request.cookies.get(COOKIE)?.value;
  if (token) {
    response.cookies.set(COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: YEAR,
      path: "/",
    });
  }
  return response;
}

export const config = {
  // Pages only: skip static files, icons, the manifest, API routes and login links
  matcher: ["/((?!_next/|api/|login/|pwa-icon/|icon|apple-icon|manifest|favicon).*)"],
};
