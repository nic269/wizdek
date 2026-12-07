import { prisma } from "@repo/database";

/**
 * The email of the account a password reset link belongs to, or null when the
 * link is unknown, used or expired. The auth server keeps each reset token as
 * a verification named after it, holding the user's id.
 */
export const findPasswordResetEmail = async (
  token: string,
  now = new Date()
): Promise<string | null> => {
  if (!token) {
    return null;
  }
  const verification = await prisma.verification.findFirst({
    select: { value: true },
    where: { expiresAt: { gt: now }, identifier: `reset-password:${token}` },
  });
  if (!verification) {
    return null;
  }
  const user = await prisma.user.findUnique({
    select: { email: true },
    where: { id: verification.value },
  });
  return user?.email ?? null;
};
