// Shared message types for main thread <-> simulation worker (PLAN section 4).
export type MainToWorkerMessage = { type: 'PING' };

export type WorkerToMainMessage = { type: 'PONG' };
