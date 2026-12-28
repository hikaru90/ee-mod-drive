<script lang="ts">
  import SearchIcon from '@lucide/svelte/icons/search'
  import { onMount } from 'svelte'
  import { beforeNavigate, goto, resolve, Item, Popover, SearchField, Text } from 'eigen-sdk/official/ui'
  import { driveApi, type NameHit } from '../client/api'
  import { driveItemKind } from '../client/display'
  import { ITEM_ICONS } from '../client/item-icons'
  import { rootLabel } from '../client/root-label'
  import { driveShownError } from '../client/shown-error'
  import { m } from '../m'

  /**
   * Drive's search field with suggestions while typing (wish fe4a12b1): the best matching files and
   * folders, typos included (drive.search), each with its icon and where it is. Arrow keys move
   * through them, Enter opens the marked one; Enter with none marked, or the last row, shows every
   * result in the list (`onsubmit`). Escape closes. The focus stays in the field throughout.
   * Only the answer to what is in the field now is shown: typing on drops the one underway.
   */
  let { value = $bindable(''), onsubmit }: { value?: string; onsubmit: () => void } = $props()

  const MIN_CHARS = 2
  const DEBOUNCE_MS = 120
  const uid = $props.id()
  const listId = `${uid}-suggestions`
  const optionId = (i: number) => `${uid}-option-${i}`

  let form = $state<HTMLFormElement | null>(null)
  let open = $state(false)
  /** The last answer, for the words it answers. */
  let answer = $state.raw<{ query: string; items: NameHit[]; error: string | null } | null>(null)
  /** The marked row: -1 none; the row after the last suggestion shows all results. */
  let active = $state(-1)
  const items = $derived(answer?.items ?? [])
  const rows = $derived(answer && !answer.error && items.length > 0 ? items.length + 1 : 0)

  let timer: ReturnType<typeof setTimeout> | undefined
  let underway: AbortController | null = null

  function drop() {
    clearTimeout(timer)
    underway?.abort()
    underway = null
  }
  function close() {
    drop()
    open = false
    active = -1
  }
  onMount(() => close)
  beforeNavigate(close)

  function typed() {
    drop()
    const query = value.trim()
    if (query.length < MIN_CHARS) {
      close()
      answer = null
      return
    }
    timer = setTimeout(() => void suggest(query), DEBOUNCE_MS)
  }

  async function suggest(query: string) {
    const mine = new AbortController()
    underway = mine
    let next: NonNullable<typeof answer>
    try {
      next = { query, items: (await driveApi.searchNames(query, mine.signal)).items, error: null }
    } catch (err) {
      next = { query, items: [], error: driveShownError(err).error }
    }
    if (underway !== mine) return
    underway = null
    answer = next
    active = -1
    open = true
  }

  const hrefOf = (item: NameHit) =>
    item.type === 'folder' ? resolve(`/drive/folder/${item.id}`) : resolve(`/drive/file/${item.id}`)
  const placeOf = (item: NameHit) => [rootLabel(item.root), ...item.path.map((c) => c.name)].join(' / ')

  function showAll() {
    close()
    onsubmit()
  }
  function pick(i: number) {
    const item = items[i]
    if (!item) return showAll()
    close()
    void goto(hrefOf(item))
  }
  function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    if (open && active >= 0) pick(active)
    else showAll()
  }
  function mark(i: number) {
    active = i
    document.getElementById(optionId(i))?.scrollIntoView({ block: 'nearest' })
  }
  function onkeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    if (event.key === 'Tab') close()
    else if (event.key === 'Escape' && open) {
      // The first Escape closes the suggestions; the words stay.
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!answer || rows === 0 || answer.query !== value.trim()) return
      event.preventDefault()
      const down = event.key === 'ArrowDown'
      if (!open) {
        open = true
        active = -1
      }
      mark(active < 0 ? (down ? 0 : rows - 1) : (active + (down ? 1 : -1) + rows) % rows)
    }
  }
  /** A plain click or tap goes there in the app; with a modifier the browser opens the link its own way. */
  function onOptionClick(event: MouseEvent, i: number) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    pick(i)
  }
</script>

<form
  bind:this={form}
  class="order-2 basis-full lg:order-none lg:basis-auto"
  onsubmit={onSubmit}
  role="search"
>
  <SearchField
    containerClass="lg:w-60"
    placeholder={m.drive_browser_search_placeholder()}
    bind:value
    oninput={typed}
    {onkeydown}
    role="combobox"
    aria-label={m.drive_browser_search_label()}
    aria-autocomplete="list"
    aria-expanded={open}
    aria-controls={listId}
    aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
    autocomplete="off"
    autocapitalize="off"
    spellcheck={false}
    enterkeyhint="search"
    data-testid="drive-search"
  />
</form>

<Popover.Root bind:open>
  <!-- The field keeps the focus: the popover neither takes it nor gives it back, and a press on a row doesn't blur the field. -->
  <Popover.Content
    customAnchor={form}
    align="start"
    side="bottom"
    trapFocus={false}
    onOpenAutoFocus={(e) => e.preventDefault()}
    onCloseAutoFocus={(e) => e.preventDefault()}
    onmousedown={(e) => e.preventDefault()}
    class="max-h-(--bits-popover-content-available-height) w-(--bits-popover-anchor-width) overflow-y-auto overscroll-contain lg:w-96"
    data-testid="drive-search-suggestions"
  >
    {#if answer?.error}
      <Text as="p" size="small" tone="destructive" role="alert">{answer.error}</Text>
    {:else if answer && items.length === 0}
      <Text as="p" size="small" tone="muted" role="status">{m.drive_browser_search_none({ query: answer.query })}</Text>
    {:else if answer}
      <div id={listId} role="listbox" aria-label={m.drive_browser_search_suggestions()} class="flex flex-col">
        {#each items as item, i (item.type + item.id)}
          {@const Icon = ITEM_ICONS[driveItemKind(item)]}
          <Item.Root
            size="xs"
            href={hrefOf(item)}
            class={active === i ? 'bg-muted' : ''}
            id={optionId(i)}
            role="option"
            aria-selected={active === i}
            tabindex={-1}
            onclick={(e: MouseEvent) => onOptionClick(e, i)}
            data-testid="drive-search-suggestion"
            data-name={item.name}
          >
            <Item.Media variant="icon"><Icon class="text-muted-foreground" aria-hidden="true" /></Item.Media>
            <Item.Content class="min-w-0">
              <span class="flex min-w-0"><Text class="min-w-0 font-medium"><span class="truncate">{item.name}</span></Text></span>
              <span class="flex min-w-0"
                ><Text size="small" tone="muted" class="min-w-0"
                  ><span class="truncate">{placeOf(item)}{item.inArchive ? ` · ${m.drive_browser_archived()}` : ''}</span></Text
                ></span
              >
            </Item.Content>
          </Item.Root>
        {/each}
        <Item.Root
          size="xs"
          class="cursor-pointer hover:bg-muted {active === items.length ? 'bg-muted' : ''}"
          id={optionId(items.length)}
          role="option"
          aria-selected={active === items.length}
          onclick={showAll}
          data-testid="drive-search-all"
        >
          <Item.Media variant="icon"><SearchIcon class="text-muted-foreground" aria-hidden="true" /></Item.Media>
          <Item.Content class="min-w-0">
            <span class="flex min-w-0"><Text class="min-w-0"><span class="truncate">{m.drive_browser_search_all({ query: value.trim() })}</span></Text></span>
          </Item.Content>
        </Item.Root>
      </div>
    {/if}
  </Popover.Content>
</Popover.Root>
