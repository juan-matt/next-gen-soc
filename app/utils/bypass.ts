import prisma from '@/utils/prisma';

export const getUtcNow = (): Date => new Date();

export const findActiveBypassPassword = (passPhrase: string, userId: string) =>
  prisma.bypassPassword.findFirst({
    select: { id: true },
    where: {
      passPhrase: passPhrase,
      isEnable: true,
      expiredDate: { gt: getUtcNow() },
      userId: userId,
      deletedAt: null
    }
  });
