import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma-mdr/schema.prisma',
  migrations: {
    path: 'prisma-mdr/migrations'
  },
  datasource: {
    url: env('DATABASE_URL_MDR')
  }
});
