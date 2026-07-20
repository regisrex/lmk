import { createSessionWithUniqueCode } from "@/lib/codes";
import { SESSION_TTL_MINUTES } from "@/lib/config";

export async function POST(request: Request) {
  const body = await request.json();
  const { pid, command, hostname } = body;

  if (typeof pid !== "number" || typeof command !== "string" || typeof hostname !== "string") {
    return Response.json(
      { error: "pid (number), command (string), and hostname (string) are required" },
      { status: 400 }
    );
  }

  const expiresAt = new Date(Date.now() + SESSION_TTL_MINUTES * 60 * 1000);
  const session = await createSessionWithUniqueCode({ pid, command, hostname, expiresAt });

  return Response.json({ code: session.code });
}
