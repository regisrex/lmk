import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { Session } from "@/app/generated/prisma/client";

const MAX_ATTEMPTS = 5;

function randomCode(): string {
  return Math.floor(Math.random() * 100000).toString().padStart(5, "0");
}

function isUniqueCodeViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function createSessionWithUniqueCode(data: {
  pid: number;
  command: string;
  hostname: string;
  expiresAt: Date;
}): Promise<Session> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await prisma.session.create({
        data: { ...data, code: randomCode() },
      });
    } catch (error) {
      if (!isUniqueCodeViolation(error)) throw error;
    }
  }
  throw new Error("Could not generate a unique session code");
}
