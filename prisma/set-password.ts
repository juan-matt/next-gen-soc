// Set (or reset) a user's login password, and optionally their username.
//
// Usage:
//   npm run set-password -- <email-or-username> <new-password> [new-username]
//
// If no user matches and the first argument is an email, a new user is created
// as INACTIVE; an admin then activates it and grants permissions on the
// "User & Permission" page.
import prisma from '@/utils/prisma';
import bcrypt from 'bcrypt';
import 'dotenv/config';

async function main() {
  const [identifierArg, password, newUsername] = process.argv.slice(2);
  if (!identifierArg || !password) {
    console.error(
      'Usage: npm run set-password -- <email-or-username> <new-password> [new-username]'
    );
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('Password must be at least 8 characters.');
    process.exit(1);
  }

  const identifier = identifierArg.trim().toLowerCase();
  const user = await prisma.users.findFirst({
    where: { OR: [{ email: identifier }, { username: identifier }] },
    select: { id: true, email: true }
  });
  if (!user) {
    if (!identifier.includes('@')) {
      console.error(
        `User '${identifier}' not found. Pass an email to create a new user.`
      );
      process.exit(1);
    }
    const created = await prisma.users.create({
      data: {
        email: identifier,
        name: identifier.split('@')[0],
        username: newUsername?.trim().toLowerCase() || null,
        password: await bcrypt.hash(password, 10),
        isActive: false
      },
      select: { email: true }
    });
    console.log(
      `User ${created.email} created (inactive). Activate it and grant permissions on the User & Permission page.`
    );
    return;
  }

  await prisma.users.update({
    where: { id: user.id },
    data: {
      password: await bcrypt.hash(password, 10),
      ...(newUsername && { username: newUsername.trim().toLowerCase() })
    }
  });
  console.log(`Password updated for ${user.email}.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
