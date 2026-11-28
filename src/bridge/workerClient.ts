import type { MainToWorkerMessage, WorkerToMainMessage } from '../worker/protocol';

export function createSimWorker(): Worker {
  return new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
}

export function ping(worker: Worker): Promise<WorkerToMainMessage> {
  return new Promise((resolve) => {
    worker.addEventListener(
      'message',
      (event: MessageEvent<WorkerToMainMessage>) => resolve(event.data),
      {
        once: true,
      },
    );
    const message: MainToWorkerMessage = { type: 'PING' };
    worker.postMessage(message);
  });
}
