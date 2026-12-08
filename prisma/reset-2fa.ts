// Break-glass: turn off 2FA for one user from the server, when nobody who can
// use Admin > User & Permission is able to log in (e.g. the only admin lost
// their phone and recovery codes).
//   docker exec -it development-demc-uernlh-web-1 npx tsx prisma/reset-2fa.ts <username or email>
import prisma from '@/utils/prisma';

const main = async (): Promise<void> => {
  const who = (process.argv[2] ?? '').trim().toLowerCase();
  if (!who) throw new Error('Usage: npx tsx prisma/reset-2fa.ts <username or email>');
  try {
    const user = await prisma.users.findFirst({ where: { OR: [{ username: who }, { email: who }], deletedAt: null } });
    if (!user) throw new Error(`No user "${who}".`);
    const removed = await prisma.userMfa.deleteMany({ where: { userId: user.id } });
    console.log(removed.count ? `2FA turned off for ${user.username ?? user.email}.` : `${user.username ?? user.email} did not have 2FA.`);
  } finally {
    await prisma.$disconnect();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
