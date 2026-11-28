import { createSimLoop } from './loop';
import type { MainToWorkerMessage, WorkerToMainMessage } from './protocol';

const FRAME_INTERVAL_MS = 16;

const loop = createSimLoop({
  post: (message: WorkerToMainMessage, transfer: Transferable[] = []) =>
    self.postMessage(message, { transfer }),
  now: () => performance.now(),
  wallClock: () => Date.now(),
  devTools: import.meta.env.DEV,
});

self.addEventListener('message', (event: MessageEvent<MainToWorkerMessage>) =>
  loop.handle(event.data),
);
setInterval(loop.runFrame, FRAME_INTERVAL_MS);
