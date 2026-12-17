<script lang="ts">
  import type { OfficeViewerModule, OfficeViewerProps } from './viewers'
  import { m } from '../m'
  import { AppUpdatedError, AppUpdatedNotice, checkUpdated, ErrorNotice, loadChunk, reloadPage, type CheckUpdated } from 'eigen-sdk/official/ui'

  /**
   * Loads a format's viewer chunk (./viewers.ts) and renders it. A load that
   * fails because a new release replaced this tab's build says "reload"; any
   * other failure shows its real error. Loaded once per mount, never retried.
   */
  let {
    load,
    viewerProps,
    check = checkUpdated,
    reload = reloadPage,
  }: {
    load: () => Promise<OfficeViewerModule>
    viewerProps: OfficeViewerProps
    check?: CheckUpdated
    reload?: () => void
  } = $props()

  // Started once, at mount: the page keys this component on the file's content.
  // svelte-ignore state_referenced_locally
  const loading = loadChunk(load, check)
</script>

{#await loading}
  <div
    class="flex flex-1 items-center justify-center text-sm text-muted-foreground"
    data-testid="drive-office-loading"
  >
    {m.drive_office_opening({ name: viewerProps.name })}
  </div>
{:then viewer}
  <viewer.default {...viewerProps} />
{:catch err}
  {#if err instanceof AppUpdatedError}
    <AppUpdatedNotice
      class="m-6"
      testid="drive-office-error"
      {reload}
      attempted={m.drive_office_load_attempted({ name: viewerProps.name })}
    />
  {:else}
    <ErrorNotice
      class="m-6"
      testid="drive-office-error"
      error={m.drive_office_load_failed({ error: err instanceof Error ? err.message : String(err) })}
      attempted={m.drive_office_load_attempted({ name: viewerProps.name })}
    />
  {/if}
{/await}
