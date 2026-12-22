<script lang="ts">
  import { Button, Input, NativeSelect, Switch } from 'eigen-sdk/official/ui'
  import type { ExcelTable, UpdateTableOp } from 'eigen-sdk/official/office/xlsx/tables'
  import TableIcon from '@lucide/svelte/icons/table'
  import { m } from '../../m'
  import { rangeName } from 'eigen-sdk/official/office/xlsx/ref'
  import { isBuiltinTableStyle, TABLE_STYLE_PRESETS } from 'eigen-sdk/official/office/xlsx/tables'

  /**
   * Excel's Table Design ribbon for the table the active cell is in: its
   * name, range (Resize), style, the style options (header row, total row,
   * banded rows/columns, first/last column, filter button) and Convert to
   * range. Each change is one `update_table` / `delete_table` operation —
   * the same as drive.sheet_table_update / _delete.
   */
  type Patch = Omit<UpdateTableOp, 'op' | 'sheet' | 'table'>
  let {
    table,
    editable,
    onupdate,
    onconvert,
  }: {
    table: ExcelTable
    editable: boolean
    onupdate: (patch: Patch) => void
    onconvert: () => void
  } = $props()

  const styles = $derived(
    TABLE_STYLE_PRESETS.some((s) => s.id === table.style.name) || !table.style.name
      ? TABLE_STYLE_PRESETS
      : [{ id: table.style.name, label: table.style.name }, ...TABLE_STYLE_PRESETS],
  )

  /** As plain text, so another change to the workbook leaves what is being typed in the fields alone. */
  const nameNow = $derived(table.displayName)
  const refNow = $derived(rangeName(table.ref))

  function commitText(e: Event & { currentTarget: HTMLInputElement }, key: 'name' | 'ref') {
    const v = e.currentTarget.value.trim()
    const cur = key === 'name' ? nameNow : refNow
    if (v === '' || v === cur) {
      e.currentTarget.value = cur
      return
    }
    onupdate(key === 'name' ? { name: v } : { ref: v })
  }

  const onEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
  }

  type Flag =
    | 'headerRow'
    | 'totalsRow'
    | 'showRowStripes'
    | 'showColumnStripes'
    | 'showFirstColumn'
    | 'showLastColumn'
    | 'autoFilter'
  const flags = $derived<Array<{ key: Flag; label: string; on: boolean }>>([
    { key: 'headerRow', label: m.drive_sheet_table_header_row(), on: table.headerRowCount > 0 },
    { key: 'totalsRow', label: m.drive_sheet_table_total_row(), on: table.totalsRowCount > 0 },
    { key: 'showRowStripes', label: m.drive_sheet_table_banded_rows(), on: table.style.showRowStripes },
    {
      key: 'showColumnStripes',
      label: m.drive_sheet_table_banded_cols(),
      on: table.style.showColumnStripes,
    },
    { key: 'showFirstColumn', label: m.drive_sheet_table_first_col(), on: table.style.showFirstColumn },
    { key: 'showLastColumn', label: m.drive_sheet_table_last_col(), on: table.style.showLastColumn },
    { key: 'autoFilter', label: m.drive_sheet_table_filter_button(), on: table.autoFilter !== null },
  ])
</script>

<div
  class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/30 px-2 py-1 text-xs"
  role="group"
  aria-label={m.drive_sheet_table_bar({ name: table.displayName })}
  data-testid="xlsx-table-bar"
>
  <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
    <TableIcon class="size-3" aria-hidden="true" />
    <Input
      dictation={false}
      class="w-32"
      value={nameNow}
      readonly={!editable}
      aria-label={m.drive_sheet_table_name_label()}
      onchange={(e) => commitText(e, 'name')}
      onkeydown={onEnter}
      data-testid="xlsx-table-name"
    />
  </span>
  <label class="inline-flex items-center gap-1.5 text-muted-foreground">
    {m.drive_sheet_table_resize()}
    <Input
      dictation={false}
      class="w-28 font-mono text-foreground"
      value={refNow}
      readonly={!editable}
      aria-label={m.drive_sheet_table_resize_label({ name: table.displayName })}
      onchange={(e) => commitText(e, 'ref')}
      onkeydown={onEnter}
      data-testid="xlsx-table-ref"
    />
  </label>
  <label class="inline-flex items-center gap-1.5 text-muted-foreground">
    {m.drive_sheet_table_style()}
    <NativeSelect
      bind:value={() => table.style.name, () => {}}
      disabled={!editable}
      onchange={(e) => onupdate({ style: e.currentTarget.value })}
      data-testid="xlsx-table-style"
    >
      {#if !table.style.name}<option value="" disabled>—</option>{/if}
      {#each styles as s (s.id)}<option value={s.id} disabled={!isBuiltinTableStyle(s.id) && s.id !== table.style.name}
          >{s.label}</option
        >{/each}
    </NativeSelect>
  </label>
  {#each flags as f (f.key)}
    <label class="inline-flex items-center gap-1 text-muted-foreground">
      <Switch
        size="sm"
        bind:checked={() => f.on, (v) => onupdate({ [f.key]: v })}
        disabled={!editable}
        data-testid="xlsx-table-{f.key}"
      />
      {f.label}
    </label>
  {/each}
  {#if editable}
    <Button variant="ghost" size="xs" class="ml-auto text-muted-foreground"
      onclick={onconvert}
      data-testid="xlsx-table-convert">{m.drive_sheet_table_convert()}</Button
    >
  {/if}
</div>
