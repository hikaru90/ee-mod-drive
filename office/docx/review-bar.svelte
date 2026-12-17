<script lang="ts">
  import type { DocxEditorView } from './edit/editor'
  import type { Reviewer } from './edit/review'
  import type { DocxEditSession } from './edit/session'
  import type { EditorState } from 'prosemirror-state'
  import CheckIcon from '@lucide/svelte/icons/check'
  import CheckCheckIcon from '@lucide/svelte/icons/check-check'
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down'
  import ChevronUpIcon from '@lucide/svelte/icons/chevron-up'
  import FileDiffIcon from '@lucide/svelte/icons/file-diff'
  import ListXIcon from '@lucide/svelte/icons/list-x'
  import XIcon from '@lucide/svelte/icons/x'
  import { Button } from 'eigen-sdk/official/ui'
  import { m } from '../../m'
  import {
    changeAt,
    decideAll,
    decideChange,
    gotoChange,
    setTracking,
    trackedChanges,
  } from './edit/review'

  /**
   * Review in the Edit layout: Track changes on or off (saved in the file,
   * settings.xml), step through the tracked changes, accept or reject the
   * one under the cursor or all of them. Tracking needs to know who is
   * editing (`reviewer`); without it the switch stays off and says why.
   */
  let {
    session,
    editor,
    pmState,
    reviewer,
    disabled,
  }: {
    session: DocxEditSession
    editor: DocxEditorView
    pmState: EditorState
    reviewer: Reviewer | null
    disabled: boolean
  } = $props()

  const tracking = $derived(pmState.doc.attrs.trackRevisions as boolean)
  const changes = $derived(trackedChanges(pmState.doc))
  const current = $derived(changeAt(pmState, changes))
  const index = $derived(current ? changes.indexOf(current) + 1 : 0)
  const WHAT = {
    insert: m.drive_docx_change_insert,
    delete: m.drive_docx_change_delete,
    format: m.drive_docx_change_format,
    paragraph: m.drive_docx_change_paragraph,
    'mark-insert': m.drive_docx_change_mark_insert,
    'mark-delete': m.drive_docx_change_mark_delete,
  } as const
  const describe = $derived.by(() => {
    if (!current) return null
    const what = current.move
      ? current.kind === 'insert'
        ? m.drive_docx_change_moved_here()
        : m.drive_docx_change_moved_away()
      : WHAT[current.kind]()
    return current.author
      ? m.drive_docx_change_by({ what, author: current.author })
      : m.drive_docx_change_by_unknown({ what })
  })
</script>

<div
  class="flex flex-wrap items-center gap-1 border-b bg-muted/10 px-2 py-1 text-xs"
  role="toolbar"
  aria-label={m.drive_docx_review()}
  data-testid="docx-review-bar"
>
  <Button
    variant={tracking ? 'secondary' : 'ghost'}
    size="sm"
    class="h-7 text-xs"
    aria-pressed={tracking}
    disabled={disabled || !reviewer}
    onclick={() => editor.run(setTracking(!tracking))}
    title={reviewer
      ? m.drive_docx_track_hint()
      : m.drive_docx_track_no_name_hint()}
    data-testid="docx-track-toggle"
  >
    <FileDiffIcon />{m.drive_docx_track_changes()}
  </Button>
  {#if !reviewer}
    <span class="text-destructive" data-testid="docx-track-off">
      {tracking
        ? m.drive_docx_track_no_name_tracking()
        : m.drive_docx_track_no_name()}
    </span>
  {/if}
  <span class="mx-1 h-5 w-px bg-border" aria-hidden="true"></span>
  <span
    class="tabular-nums text-muted-foreground"
    data-testid="docx-change-count"
    aria-live="polite"
  >
    {changes.length === 0
      ? m.drive_docx_changes_none()
      : current
        ? m.drive_docx_change_n_of({ n: index, total: changes.length })
        : changes.length === 1
          ? m.drive_docx_changes_one()
          : m.drive_docx_changes_many({ count: changes.length })}
  </span>
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label={m.drive_docx_change_previous()}
    disabled={changes.length === 0}
    onclick={() => editor.run(gotoChange(-1))}><ChevronUpIcon /></Button
  >
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label={m.drive_docx_change_next()}
    disabled={changes.length === 0}
    onclick={() => editor.run(gotoChange(1))}><ChevronDownIcon /></Button
  >
  {#if describe}<span class="text-muted-foreground" data-testid="docx-change-current"
      >{describe}</span
    >{/if}
  <Button
    variant="ghost"
    size="sm"
    class="h-7 text-xs"
    disabled={disabled || !current}
    onclick={() => current && editor.run(decideChange(session, current, true))}
    data-testid="docx-change-accept"><CheckIcon />{m.drive_docx_accept()}</Button
  >
  <Button
    variant="ghost"
    size="sm"
    class="h-7 text-xs"
    disabled={disabled || !current}
    onclick={() => current && editor.run(decideChange(session, current, false))}
    data-testid="docx-change-reject"><XIcon />{m.drive_docx_reject()}</Button
  >
  <Button
    variant="ghost"
    size="sm"
    class="h-7 text-xs"
    disabled={disabled || changes.length === 0}
    onclick={() => editor.run(decideAll(session, true))}
    data-testid="docx-change-accept-all"><CheckCheckIcon />{m.drive_docx_accept_all()}</Button
  >
  <Button
    variant="ghost"
    size="sm"
    class="h-7 text-xs"
    disabled={disabled || changes.length === 0}
    onclick={() => editor.run(decideAll(session, false))}
    data-testid="docx-change-reject-all"><ListXIcon />{m.drive_docx_reject_all()}</Button
  >
</div>
