import { adminAccess } from "@/lib/admin-access";
import { auth } from "@/lib/auth";
import { now } from "@/lib/clock";
import { claimPrintJobs } from "@/server/admin/print-queue";

export async function POST(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (adminAccess(session?.user) !== "ALLOWED") return new Response("Not found", { status: 404 });
  return Response.json({ orderIds: await claimPrintJobs(now()) }, { headers: { "Cache-Control": "no-store" } });
}
