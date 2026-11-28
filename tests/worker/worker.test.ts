import { expect, it } from 'vitest';
import { createSimWorker } from '@/bridge/worker';
import type { WorkerToMainMessage } from '@/worker/protocol';

it('starts a game in the worker and answers with a UI snapshot', async () => {
  const worker = createSimWorker();
  const firstMessage = new Promise<WorkerToMainMessage>((resolve) => worker.onMessage(resolve));
  worker.send({
    type: 'INIT',
    game: { kind: 'new', seed: 1, ownerName: 'Budi', shopName: 'Toko Budi' },
  });
  await expect(firstMessage).resolves.toMatchObject({
    type: 'UI_SNAPSHOT',
    speed: 0,
    snapshot: { day: 1, shopName: 'Toko Budi' },
  });
  worker.terminate();
});
