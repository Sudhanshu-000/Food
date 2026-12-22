import bcrypt from 'bcryptjs';
import { PrismaClient } from '@ghar-ka-khana/database';

async function main() {
  const prisma = new PrismaClient();
  try {
    const email = (process.env.ADMIN_EMAIL ?? process.env.SUPER_ADMIN_EMAIL ?? 'admin@gharkakhana.local')
      .trim()
      .toLowerCase();
    const rawPhone = (process.env.ADMIN_PHONE ?? process.env.SUPER_ADMIN_PHONE ?? '9000000001').replace(/\D/g, '');
    const phone = rawPhone.length === 10 ? `+91${rawPhone}` : `+${rawPhone}`;
    const password = process.env.ADMIN_PASSWORD ?? process.env.SUPER_ADMIN_PASSWORD ?? 'Admin@12345';
    const name = process.env.ADMIN_NAME ?? 'Ghar Ka Khana Admin';
    const rounds = Number(process.env.BCRYPT_ROUNDS ?? 12);

    if (!email || !phone) {
      throw new Error('ADMIN_EMAIL and ADMIN_PHONE are required');
    }

    const passwordHash = await bcrypt.hash(password, rounds);
    const now = new Date();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
    });

    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          role: 'ADMIN',
          status: 'ACTIVE',
          name,
          email,
          phone,
          passwordHash,
          emailVerifiedAt: existing.emailVerifiedAt ?? now,
          phoneVerifiedAt: existing.phoneVerifiedAt ?? now,
          deletedAt: null,
        },
      });
      console.log(`Admin account updated: ${email} (${phone})`);
    } else {
      await prisma.user.create({
        data: {
          role: 'ADMIN',
          status: 'ACTIVE',
          name,
          email,
          phone,
          passwordHash,
          emailVerifiedAt: now,
          phoneVerifiedAt: now,
        },
      });
      console.log(`Admin account created: ${email} (${phone})`);
    }

    console.log(`Login password: ${password}`);
    console.log('Admin panel: http://localhost:3002/login');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Failed to seed admin:', error);
  process.exit(1);
});
