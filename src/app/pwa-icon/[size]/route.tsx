import { ImageResponse } from "next/og";
import { Logo } from "../../icon";

// App icons for the web app manifest. Android only offers "Install" when both 192 px and 512 px exist.
const SIZES = [192, 512];

export function generateStaticParams() {
  return SIZES.map((size) => ({ size: String(size) }));
}

export async function GET(_request: Request, ctx: RouteContext<"/pwa-icon/[size]">) {
  const px = Number((await ctx.params).size);
  if (!SIZES.includes(px)) return new Response("Not found", { status: 404 });
  return new ImageResponse(<Logo px={px} />, { width: px, height: px });
}
