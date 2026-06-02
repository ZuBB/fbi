import IORedis from 'ioredis';

import { runtimeConfig } from '../../shared/config/runtime.js';

export function createRedisConnection() {
  return new IORedis({
    host: runtimeConfig.redis.host,
    port: runtimeConfig.redis.port,
    maxRetriesPerRequest: runtimeConfig.redis.maxRetriesPerRequest,
  });
}
