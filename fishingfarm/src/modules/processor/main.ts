import { createDatabase } from '../../infra/db/client.js';
import { ensureSchema } from '../../infra/db/ensure-schema.js';
import { ensureDirectory } from '../../shared/fs/ensure-data-dir.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createProcessorService } from './processor-service.js';

async function bootstrap() {
  console.info('[processor] using sqlite db', runtimeConfig.sqlite.filePath);
  await ensureDirectory(runtimeConfig.sqlite.dataDir);

  const db = createDatabase();
  await ensureSchema(db);

  const service = createProcessorService({ db });

  await service.start();

  const shutdown = async () => {
    await service.stop();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('[processor] bootstrap failed', {
    filePath: runtimeConfig.sqlite.filePath,
    dataDir: runtimeConfig.sqlite.dataDir,
    error,
  });
  process.exit(1);
});
