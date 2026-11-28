import { mount } from 'svelte';
import App from './ui/App.svelte';
import './ui/app.css';

const target = document.getElementById('app');
if (!target) throw new Error('#app element not found');

// Dev-only pages, never bundled into a production build.
if (import.meta.env.DEV && new URLSearchParams(location.search).get('dev') === 'save-editor') {
  const { default: SaveEditor } = await import('./dev/SaveEditor.svelte');
  mount(SaveEditor, { target });
} else {
  mount(App, { target });
}
