<script lang="ts">
  import { onMount } from 'svelte';
  import { counters, game } from '../bridge/game.svelte';

  // Dev-only performance overlay (PLAN section 8), toggled with the backquote key.
  let visible = $state(false);
  let fps = $state(0);
  let frameMs = $state(0);
  let messagesPerSecond = $state(0);
  let uiUpdatesPerSecond = $state(0);
  let maxUiUpdatesPerSecond = $state(0);
  let uiUpdatesTotal = $state(0);
  let longTasks = $state(0);

  onMount(() => {
    let frames = 0;
    let frameTotalMs = 0;
    let lastFrameAt = performance.now();
    let lastCounters = { ...counters };
    let animationFrame = 0;

    const countFrame = (at: number) => {
      frames += 1;
      frameTotalMs += at - lastFrameAt;
      lastFrameAt = at;
      animationFrame = requestAnimationFrame(countFrame);
    };
    animationFrame = requestAnimationFrame(countFrame);

    const everySecond = setInterval(() => {
      fps = frames;
      frameMs = frames > 0 ? frameTotalMs / frames : 0;
      messagesPerSecond = counters.workerMessages - lastCounters.workerMessages;
      uiUpdatesPerSecond = counters.uiUpdates - lastCounters.uiUpdates;
      maxUiUpdatesPerSecond = Math.max(maxUiUpdatesPerSecond, uiUpdatesPerSecond);
      uiUpdatesTotal = counters.uiUpdates;
      lastCounters = { ...counters };
      frames = 0;
      frameTotalMs = 0;
    }, 1000);

    const longTaskObserver = new PerformanceObserver((list) => {
      longTasks += list.getEntries().length;
    });
    longTaskObserver.observe({ type: 'longtask', buffered: true });

    return () => {
      cancelAnimationFrame(animationFrame);
      clearInterval(everySecond);
      longTaskObserver.disconnect();
    };
  });
</script>

<svelte:window onkeydown={(event) => event.key === '`' && (visible = !visible)} />

{#if visible}
  <aside data-testid="dev-overlay">
    <div>fps <b data-testid="dev-fps">{fps}</b> · frame {frameMs.toFixed(1)} ms</div>
    <div>
      tick p50 {game.perf?.tickP50Ms.toFixed(3) ?? '–'} ms · p95
      <b data-testid="dev-tick-p95">{game.perf?.tickP95Ms.toFixed(3) ?? '–'}</b> ms
    </div>
    <div>
      ticks/s {game.perf?.ticksPerSecond.toFixed(0) ?? '–'} · agents
      <b data-testid="dev-agents">{game.perf?.agents ?? 0}</b>
    </div>
    <div>messages/s {messagesPerSecond}</div>
    <div>
      UI updates/s {uiUpdatesPerSecond} (max
      <b data-testid="dev-ui-max">{maxUiUpdatesPerSecond}</b>, total
      <b data-testid="dev-ui-total">{uiUpdatesTotal}</b>)
    </div>
    <div>long tasks <b data-testid="dev-long-tasks">{longTasks}</b></div>
    <div class="crowd">
      keep agents
      {#each [0, 50, 200] as count (count)}
        <button onclick={() => game.devKeepAgents(count)}>{count}</button>
      {/each}
      · hire staff
      <button data-testid="dev-hire-staff" onclick={() => game.devHireStaff(10)}>10</button>
    </div>
    <!-- Same tab: a game left running elsewhere would autosave over the edits. -->
    <div><a href="?dev=save-editor">save editor</a></div>
  </aside>
{/if}

<style>
  aside {
    position: fixed;
    left: 8px;
    bottom: 8px;
    z-index: 30;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgb(20 20 20 / 85%);
    color: #e6f4f1;
    font:
      12px/1.5 ui-monospace,
      monospace;
  }

  .crowd button {
    padding: 0 6px;
    font: inherit;
    color: inherit;
    background: transparent;
    border-color: #e6f4f1;
  }
</style>
