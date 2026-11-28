import type { MainToWorkerMessage, WorkerToMainMessage } from './protocol';

function post(message: WorkerToMainMessage): void {
  self.postMessage(message);
}

self.addEventListener('message', (event: MessageEvent<MainToWorkerMessage>) => {
  if (event.data.type === 'PING') post({ type: 'PONG' });
});
