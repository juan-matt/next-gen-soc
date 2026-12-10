import { dbSsl } from '@/utils/db-tls';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../../../prisma-mdr/client/client';

const globalForPrisma = globalThis as unknown as { prismaMDR: PrismaClient };

const createPrismaClientMDR = () => {
  const adapterMDR = new PrismaMariaDb({
    ssl: dbSsl(),
    host: process.env.DATABASE_HOST_MDR!,
    port: parseInt(process.env.DATABASE_PORT_MDR!),
    user: process.env.DATABASE_USER_MDR!,
    password: process.env.DATABASE_PASSWORD_MDR!,
    database: process.env.DATABASE_NAME_MDR!
  });
  return new PrismaClient({ adapter: adapterMDR });
};

const prismaMDR: PrismaClient =
  globalForPrisma.prismaMDR ?? createPrismaClientMDR();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prismaMDR = prismaMDR;
}

export default prismaMDR;
