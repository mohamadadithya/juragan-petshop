import { expect, it } from 'vitest';
import { createSimWorker } from '@/bridge/worker';
import type { WorkerToMainMessage } from '@/worker/protocol';

it('starts a game in the worker and answers with a UI snapshot', async () => {
  const worker = createSimWorker();
  const firstSnapshot = new Promise<WorkerToMainMessage>((resolve) =>
    worker.onMessage((message) => {
      if (message.type === 'UI_SNAPSHOT') resolve(message);
    }),
  );
  worker.send({
    type: 'INIT',
    game: { kind: 'new', seed: 1, ownerName: 'Budi', shopName: 'Toko Budi', ownerGender: 'male' },
  });
  await expect(firstSnapshot).resolves.toMatchObject({
    type: 'UI_SNAPSHOT',
    speed: 0,
    snapshot: { day: 1, shopName: 'Toko Budi' },
  });
  worker.terminate();
});
