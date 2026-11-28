import type { MainToWorkerMessage, WorkerToMainMessage } from '../worker/protocol';

export interface SimWorker {
  send: (message: MainToWorkerMessage) => void;
  onMessage: (listener: (message: WorkerToMainMessage) => void) => void;
  terminate: () => void;
}

/** Starts the simulation worker behind a typed message API. */
export function createSimWorker(): SimWorker {
  const worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), {
    type: 'module',
  });
  return {
    send: (message) => worker.postMessage(message),
    onMessage: (listener) =>
      worker.addEventListener('message', (event: MessageEvent<WorkerToMainMessage>) =>
        listener(event.data),
      ),
    terminate: () => worker.terminate(),
  };
}
