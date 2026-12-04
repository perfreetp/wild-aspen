<script lang="ts">
  import TopBar from './components/TopBar.svelte';
  import LeftPanel from './components/LeftPanel.svelte';
  import RightPanel from './components/RightPanel.svelte';
  import CanvasStage from './components/CanvasStage.svelte';
  import StatusBar from './components/StatusBar.svelte';
  import ExportDialog from './components/ExportDialog.svelte';
  import { store } from './lib/store.svelte';
</script>

<div class="app-shell">
  <TopBar />
  <div class="workspace">
    <LeftPanel />
    <main class="stage-cell">
      <CanvasStage />
    </main>
    <RightPanel />
  </div>
  <StatusBar />
  <ExportDialog />
  {#if store.state.ui.toast}
    <div class="toast" role="status">{store.state.ui.toast}</div>
  {/if}
</div>
