import { createDatabase } from './infra/db/client.js';
import { ensureSchema } from './infra/db/ensure-schema.js';
import { createRedisConnection } from './infra/redis/connection.js';
import { ensureDirectory } from './shared/fs/ensure-data-dir.js';
import { runtimeConfig } from './shared/config/runtime.js';
import { createMessageProcessorService } from './modules/chat/message-processor-service.js';

async function bootstrap() {
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const redis = createRedisConnection();
  const service = createMessageProcessorService({ db, redis });

  await service.start();

  const shutdown = async () => {
    await service.stop();
    await db.destroy();
    await redis.quit();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('[message-processor] bootstrap failed', error);
  process.exit(1);
});
