import { describeProviders } from "@/lib/chain";
import { checkAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// কোন প্রোভাইডারে কয়টা key আছে ও কোনটা বিশ্রামে। key-এর মান কখনো পাঠানো হয় না।
export async function GET(req: Request) {
  if (!checkAuth(req)) {
    return new Response(JSON.stringify({ error: "পাসওয়ার্ড ভুল" }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  return new Response(
    JSON.stringify({
      passwordProtected: Boolean(process.env.APP_PASSWORD),
      providers: describeProviders(),
    }),
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}
