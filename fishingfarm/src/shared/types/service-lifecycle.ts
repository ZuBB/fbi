export type ServiceLifecycle = {
  start(): Promise<void>;
  stop(): Promise<void>;
};
