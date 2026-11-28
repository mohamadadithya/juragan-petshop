<script lang="ts">
  import { createSimWorker, ping } from '../bridge/workerClient';
  import { id } from '../i18n/id';

  let status: string = $state(id.workerConnecting);

  $effect(() => {
    const worker = createSimWorker();
    ping(worker).then(() => (status = id.workerPong));
    return () => worker.terminate();
  });
</script>

<main>
  <h1>{id.appTitle}</h1>
  <p data-testid="worker-status">{status}</p>
</main>
