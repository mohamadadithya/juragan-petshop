<script lang="ts">
  import { game } from '../bridge/game.svelte';
  import GameScreen from './GameScreen.svelte';
  import MainMenu from './MainMenu.svelte';
  import Notices from './Notices.svelte';
</script>

{#if game.screen === 'menu'}
  <MainMenu />
{:else}
  <GameScreen />
{/if}

<Notices />

{#if import.meta.env.DEV}
  {#await import('../dev/DevOverlay.svelte') then { default: DevOverlay }}
    <DevOverlay />
  {/await}
{/if}
