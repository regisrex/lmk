import webpush from "web-push";
import { prisma } from "@/lib/prisma";

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT ?? "mailto:admin@lmk.app",
  process.env.VAPID_PUBLIC_KEY ?? "",
  process.env.VAPID_PRIVATE_KEY ?? ""
);

export async function notifySubscribers(
  sessionId: string,
  payload: { title: string; body: string; tag?: string }
): Promise<void> {
  const subscriptions = await prisma.subscription.findMany({ where: { sessionId } });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload)
        );
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.subscription.delete({ where: { id: sub.id } }).catch(() => {});
        } else {
          console.error("push send failed:", error);
        }
      }
    })
  );
}
