import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { COOKIE } from "@/lib/data";

// Personal login link: /login/<token> stores the token in a cookie for a year.
export async function GET(request: Request, ctx: RouteContext<"/login/[token]">) {
  const { token } = await ctx.params;
  const { data } = await db().from("members").select("id").eq("login_token", token).maybeSingle();
  if (!data) {
    return new NextResponse("Ungültiger Link.", { status: 404 });
  }
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  return NextResponse.redirect(new URL("/", request.url));
}
