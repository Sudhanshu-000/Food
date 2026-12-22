#!/usr/bin/env node
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
try {
  const rows = await prisma.$queryRawUnsafe(`
    SELECT
      current_database() AS database,
      (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS tables,
      (SELECT count(*)::int FROM pg_trigger WHERE tgname LIKE 'trg_%_geo') AS geo_triggers,
      (SELECT count(*)::int FROM pg_proc WHERE proname IN ('gkk_nearby_sellers', 'gkk_nearby_riders')) AS geo_functions,
      (SELECT postgis_version()) AS postgis,
      (SELECT count(*)::int FROM users WHERE role = 'ADMIN') AS admins
  `);
  const info = rows[0];
  console.log(`✅ Connected to PostgreSQL database "${info.database}"`);
  console.log(`   tables=${info.tables}  geo_triggers=${info.geo_triggers}  geo_functions=${info.geo_functions}`);
  console.log(`   postgis=${info.postgis}`);
  console.log(`   admins=${info.admins}`);
} catch (error) {
  console.error('❌ DB check failed:', error?.message ?? error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
