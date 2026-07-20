import { prisma } from "@/lib/prisma";
import { SESSION_TTL_MINUTES } from "@/lib/config";
import { notifySubscribers } from "@/lib/push";

const TERMINAL_EVENTS = { completed: "COMPLETED", failed: "FAILED" } as const;

function formatRuntime(createdAt: Date): string {
  const minutes = Math.max(1, Math.round((Date.now() - createdAt.getTime()) / 60000));
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

export async function POST(request: Request) {
  const body = await request.json();
  const { code, event, cpu, memory, exitCode } = body;

  if (typeof code !== "string" || (event !== "heartbeat" && event !== "completed" && event !== "failed")) {
    return Response.json(
      { error: "code (string) and event ('heartbeat' | 'completed' | 'failed') are required" },
      { status: 400 }
    );
  }

  const session = await prisma.session.findUnique({ where: { code } });
  if (!session || session.expiresAt < new Date()) {
    return Response.json({ error: "session not found or expired" }, { status: 404 });
  }
  if (session.status !== "ACTIVE") {
    return Response.json({ error: "session is no longer active" }, { status: 409 });
  }

  const runtime = formatRuntime(session.createdAt);

  if (event === "heartbeat") {
    await prisma.session.update({
      where: { code },
      data: {
        cpu: typeof cpu === "number" ? cpu : undefined,
        memoryBytes: typeof memory === "number" ? BigInt(memory) : undefined,
        lastHeartbeatAt: new Date(),
        expiresAt: new Date(Date.now() + SESSION_TTL_MINUTES * 60 * 1000),
      },
    });
    await notifySubscribers(session.id, {
      title: "🔄 Process still running",
      body: `${session.command}\nRuntime: ${runtime}${typeof cpu === "number" ? `\nCPU: ${Math.round(cpu)}%` : ""}`,
      tag: session.code,
    });
  } else {
    await prisma.session.update({
      where: { code },
      data: {
        status: TERMINAL_EVENTS[event as "completed" | "failed"],
        completedAt: new Date(),
        exitCode: typeof exitCode === "number" ? exitCode : undefined,
      },
    });
    const title = event === "completed" ? "✅ Process completed" : "❌ Process failed";
    const exitLine = typeof exitCode === "number" ? `\nExit code: ${exitCode}` : "";
    await notifySubscribers(session.id, {
      title,
      body: `${session.command}${exitLine}\nRuntime: ${runtime}`,
      tag: session.code,
    });
  }

  return Response.json({ ok: true });
}
