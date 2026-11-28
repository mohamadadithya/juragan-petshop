import { expect, it } from 'vitest';
import { createSimWorker, ping } from '../../src/bridge/workerClient';

it('worker answers PING with PONG', async () => {
  const worker = createSimWorker();
  await expect(ping(worker)).resolves.toEqual({ type: 'PONG' });
  worker.terminate();
});
