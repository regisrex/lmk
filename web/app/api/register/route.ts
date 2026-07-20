import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const body = await request.json();
  const { code, subscription } = body;
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;

  if (
    typeof code !== "string" ||
    typeof endpoint !== "string" ||
    typeof p256dh !== "string" ||
    typeof auth !== "string"
  ) {
    return Response.json(
      { error: "code and subscription.{endpoint, keys.p256dh, keys.auth} are required" },
      { status: 400 }
    );
  }

  const session = await prisma.session.findUnique({ where: { code } });
  if (!session || session.expiresAt < new Date()) {
    return Response.json({ error: "session not found or expired" }, { status: 404 });
  }

  await prisma.subscription.create({
    data: { sessionId: session.id, endpoint, auth, p256dh },
  });

  return Response.json({ ok: true, command: session.command });
}
