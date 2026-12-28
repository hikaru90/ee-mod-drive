import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import type { DriveItem, DriveOrigin } from '../client/api'
import { DRIVE_UPLOADS_KEY } from '../client/drive-uploads'
import DriveBrowser from './drive-browser.svelte'

const { gotoMock, invalidateAllMock, invalidateMock, beforeNavigateMock, send, api } = vi.hoisted(
  () => ({
    gotoMock: vi.fn(),
    invalidateAllMock: vi.fn(),
    invalidateMock: vi.fn(),
    beforeNavigateMock: vi.fn(),
    /** The upload endpoint, one file per request (what xhrUpload sends). */
    send: vi.fn(),
    api: {
      archive: vi.fn(),
      unarchive: vi.fn(),
      createFolder: vi.fn(),
      createDocument: vi.fn(),
      upload: vi.fn(),
      move: vi.fn(),
      readText: vi.fn(),
    },
  }),
)
// The full module (the UI kit re-exports afterNavigate, replaceState…), with this spec's spies over it.
vi.mock('$app/navigation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  goto: gotoMock,
  invalidate: invalidateMock,
  invalidateAll: invalidateAllMock,
  afterNavigate: vi.fn(),
  beforeNavigate: beforeNavigateMock,
}))
vi.mock('../client/upload-xhr', () => ({
  xhrUpload: (...args: unknown[]) => send(...args),
}))
vi.mock('$app/paths', () => ({ base: '', resolve: (path: string) => path }))
vi.mock('../client/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../client/api')>()
  return { ...real, driveApi: { ...real.driveApi, ...api } }
})

const at = '2026-11-04T10:00:00.000Z'
const folder: DriveItem & { canEdit: boolean; canManage: boolean } = {
  type: 'folder',
  id: 'f1',
  name: 'Projects',
  parentId: null,
  ownerId: 'u1',
  updatedAt: at,
  trashedAt: null,
  canEdit: true,
  canManage: true,
}
const image: DriveItem & { canEdit: boolean; canManage: boolean } = {
  type: 'file',
  id: 'i1',
  name: 'mood.png',
  parentId: null,
  ownerId: 'u2',
  updatedAt: at,
  trashedAt: null,
  size: 2048,
  mime: 'image/png',
  canEdit: false,
  canManage: false,
}
const newFolder: DriveItem & { canEdit: boolean; canManage: boolean } = {
  ...folder,
  id: 'f-new',
  name: 'Fresh',
}

/**
 * The app's stylesheet is the core's, so a spec here renders unstyled. This writes the layout utilities the
 * toolbar uses (Tailwind's own values and breakpoints) into the page, so its real positions can be measured.
 * A placement or width class on the toolbar or its direct children that this does not know throws: add it,
 * or the measured layout is not the app's.
 */
function layoutSheet(toolbar: HTMLElement): HTMLStyleElement {
  const FIXED: Record<string, string> = {
    flex: 'display:flex',
    'inline-flex': 'display:inline-flex',
    hidden: 'display:none',
    relative: 'position:relative',
    absolute: 'position:absolute',
    'flex-row': 'flex-direction:row',
    'flex-wrap': 'flex-wrap:wrap',
    'flex-auto': 'flex:auto',
    'flex-1': 'flex:1',
    'shrink-0': 'flex-shrink:0',
    'items-center': 'align-items:center',
    'items-stretch': 'align-items:stretch',
    'justify-center': 'justify-content:center',
    'whitespace-nowrap': 'white-space:nowrap',
    'basis-full': 'flex-basis:100%',
    'basis-auto': 'flex-basis:auto',
    'order-none': 'order:0',
    'wrap-anywhere': 'overflow-wrap:anywhere',
    'w-full': 'width:100%',
    'w-fit': 'width:fit-content',
    'max-w-full': 'max-width:100%',
  }
  const SPACED: Record<string, string> = {
    gap: 'gap', 'gap-x': 'column-gap', 'gap-y': 'row-gap', p: 'padding', px: 'padding-inline', py: 'padding-block',
    pl: 'padding-left', pr: 'padding-right', w: 'width', h: 'height', 'min-w': 'min-width',
  }
  const BREAKPOINTS: Record<string, string> = { '': '0rem', sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem' }
  const LAYOUT = /^-?(order|basis|flex|grid|inline|block|hidden|contents|gap|m[xytblr]?|w|min-w|max-w|grow|shrink|self|float)(-|$)/
  const declaration = (utility: string): string | null => {
    if (FIXED[utility]) return FIXED[utility]
    const order = /^order-(\d+)$/.exec(utility)
    if (order) return `order:${order[1]}`
    const height = /^h-\((--[\w-]+)\)$/.exec(utility)
    if (height) return `height:var(${height[1]})`
    const spaced = /^([a-z-]+)-(\d+(?:\.5)?)$/.exec(utility)
    const property = spaced && SPACED[spaced[1]!]
    return property ? `${property}:${Number(spaced[2]) / 4}rem` : null
  }
  const parts = [toolbar, ...toolbar.children]
  const inToolbar = '[data-testid="drive-toolbar"], [data-testid="drive-toolbar"] *'
  const rules = Object.fromEntries(Object.keys(BREAKPOINTS).map((b) => [b, new Set<string>()]))
  for (const el of [toolbar, ...toolbar.querySelectorAll('*')])
    for (const name of el.classList) {
      const [, variant = '', utility = ''] = /^(?:([\w-]+):)?([^:]+)$/.exec(name) ?? []
      if (!utility || !(variant in BREAKPOINTS)) continue
      const css = declaration(utility)
      if (css) rules[variant]!.add(`.${CSS.escape(name)}:is(${inToolbar}){${css}}`)
      else if (parts.includes(el) && LAYOUT.test(utility)) throw new Error(`layoutSheet does not know "${name}"`)
    }
  const sheet = document.createElement('style')
  sheet.textContent = `:root{--control-h:32px;--control-h-xs:24px}*{box-sizing:border-box}body{margin:0}
${Object.entries(BREAKPOINTS).map(([b, from]) => `@media (width >= ${from}){${[...rules[b]!].join('')}}`).join('\n')}`
  document.head.append(sheet)
  return sheet
}

/** A drag event as the browser fires it, carrying `data`. */
function fire(target: Element, type: string, data: DataTransfer) {
  target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
}
function desktopFiles(...names: string[]) {
  const data = new DataTransfer()
  for (const n of names) data.items.add(new File(['x'], n))
  return data
}
const rowNamed = (name: string) =>
  page
    .getByTestId('drive-row')
    .elements()
    .find((el) => el.getAttribute('data-name') === name)!

const describe_ = {
  'folder:f1': { ownerName: 'Ada Owner', shared: true, readOnlyFrom: null },
  'file:i1': { ownerName: 'Ben Member', shared: null, readOnlyFrom: null },
}

describe('drive-browser: the full-width listing', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetAllMocks()
    // A fresh tab: no uploads from an earlier test.
    delete (globalThis as Record<symbol, unknown>)[DRIVE_UPLOADS_KEY]
  })

  it('lists items with owner initials and name, size, and a sharing badge where the viewer may know', async () => {
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        items: [folder, image],
        canEdit: true,
        describe: describe_,
      },
    })
    const rows = page.getByTestId('drive-row')
    await expect.element(rows.first()).toHaveAttribute('data-name', 'Projects')
    await expect.element(page.getByTestId('drive-list')).toBeInTheDocument()
    await expect.element(page.getByText('Ada Owner')).toBeInTheDocument()
    await expect.element(page.getByText('AO')).toBeInTheDocument()
    await expect.element(page.getByText('Ben Member')).toBeInTheDocument()
    await expect.element(page.getByText('2.0 KB')).toBeInTheDocument()
    // Shared: only the folder (the image's sharing is not the viewer's to know).
    expect(page.getByTestId('drive-shared-badge').elements()).toHaveLength(1)
  })

  it('pages a source folder with 2,000 files and keeps the last file reachable', async () => {
    const files = Array.from({ length: 2_000 }, (_, i) => ({
      ...image,
      id: `source-${i}`,
      name: `file-${String(i).padStart(4, '0')}.txt`,
      mime: 'text/plain',
    }))
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'source-root',
        root: { label: 'GitHub', href: '/drive/folder/source-root' },
        items: files,
        canEdit: false,
      },
    })
    const rows = page.getByTestId('drive-row')
    await expect.element(rows.last()).toHaveAttribute('data-name', 'file-0199.txt')
    expect(rows.elements()).toHaveLength(200)
    await expect.element(page.getByTestId('drive-page-summary')).toHaveTextContent('1–200 of 2,000')
    await expect.element(page.getByTestId('drive-page-previous')).toBeDisabled()
    for (let i = 0; i < 9; i++) await page.getByTestId('drive-page-next').click()
    await expect
      .element(page.getByTestId('drive-page-summary'))
      .toHaveTextContent('1,801–2,000 of 2,000')
    await expect.element(page.getByTestId('drive-page-next')).toBeDisabled()
    await expect.element(rows.first()).toHaveAttribute('data-name', 'file-1800.txt')
    await expect.element(rows.last()).toHaveAttribute('data-name', 'file-1999.txt')
    expect(rows.elements()).toHaveLength(200)
    // exact: the row's Download action is a link whose label also contains the name.
    await expect
      .element(page.getByRole('link', { name: 'file-1999.txt', exact: true }))
      .toHaveAttribute('href', '/drive/file/source-1999')
  }, 15_000)

  it('new search results start again at their first page', async () => {
    const many = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        ...image,
        id: `${prefix}-${i}`,
        name: `${prefix}-${String(i).padStart(4, '0')}.txt`,
        mime: 'text/plain',
      }))
    const base = {
      folderId: 'source-root',
      root: { label: 'GitHub', href: '/drive/folder/source-root' },
      items: [],
      canEdit: false,
    }
    const { rerender } = render(DriveBrowser, {
      props: { company: null, ...base, query: 'a', results: many('a', 450) },
    })
    await page.getByTestId('drive-page-next').click()
    await page.getByTestId('drive-page-next').click()
    await expect.element(page.getByTestId('drive-page-summary')).toHaveTextContent('401–450 of 450')
    await rerender({ ...base, query: 'b', results: many('b', 900) })
    await expect.element(page.getByTestId('drive-page-summary')).toHaveTextContent('1–200 of 900')
    await expect
      .element(page.getByTestId('drive-row').first())
      .toHaveAttribute('data-name', 'b-0000.txt')
  })

  it('shows the month and year each file is from, and what kind of date it is', async () => {
    const photo = {
      ...image,
      id: 'i2',
      name: 'harbour.jpg',
      dated: { at: '2019-03-14T09:30:00.000Z', kind: 'taken' as const },
    }
    const upload = {
      ...image,
      id: 'i3',
      name: 'notes.png',
      dated: { at: '2026-11-04T10:00:00.000Z', kind: 'uploaded' as const },
    }
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        items: [folder, photo, upload],
        canEdit: true,
        describe: {},
      },
    })
    const dated = page.getByTestId('drive-dated')
    await expect.element(dated.nth(0)).toHaveTextContent('Mar 2019')
    await expect.element(dated.nth(0)).toHaveTextContent('taken')
    await expect.element(dated.nth(0)).toHaveAttribute('title', 'Taken March 2019')
    await expect.element(dated.nth(1)).toHaveTextContent('Nov 2026')
    await expect.element(dated.nth(1)).toHaveTextContent('uploaded')
    // Folders are not from a date.
    expect(dated.elements()).toHaveLength(2)
  })

  it('the grid says when a file is from too', async () => {
    const photo = {
      ...image,
      id: 'i2',
      name: 'harbour.jpg',
      dated: { at: '2019-03-14T09:30:00.000Z', kind: 'taken' as const },
    }
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [photo], canEdit: true, describe: {} },
    })
    await page.getByTestId('drive-view-grid').click()
    await expect.element(page.getByTestId('drive-dated')).toHaveTextContent('Mar 2019')
  })

  it('a read-only source folder: "<source> · read-only" badges, no toolbar actions, no row edits', async () => {
    const overview: DriveItem & { canEdit: boolean; canManage: boolean } = {
      type: 'file',
      id: 's1',
      name: 'Overview.md',
      parentId: 'root',
      ownerId: 'repos',
      updatedAt: at,
      trashedAt: null,
      size: 10,
      mime: 'text/markdown',
      canEdit: false,
      canManage: false,
    }
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'root',
        items: [overview],
        canEdit: false,
        describe: { 'file:s1': { ownerName: 'GitHub', shared: false, readOnlyFrom: 'GitHub' } },
      },
    })
    await expect
      .element(page.getByTestId('drive-readonly-badge'))
      .toHaveTextContent('GitHub · read-only')
    expect(page.getByTestId('drive-new-folder-button').elements()).toHaveLength(0)
    expect(page.getByTestId('drive-upload').elements()).toHaveLength(0)
    expect(page.getByTestId('drive-rename').elements()).toHaveLength(0)
    expect(page.getByTestId('drive-archive').elements()).toHaveLength(0)
    expect(page.getByTestId('drive-share').elements()).toHaveLength(0)
  })

  it('previews images in the list view too, in place of the kind icon', async () => {
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [folder, image], canEdit: true },
    })
    await expect.element(page.getByTestId('drive-row').nth(1)).toBeInTheDocument()
    const thumbs = page.getByTestId('drive-list-thumb')
    expect(thumbs.elements()).toHaveLength(1)
    await expect.element(thumbs).toHaveAttribute('src', `/api/drive/files/i1/content?thumb=1&v=${Date.parse(at)}`)
  })

  it('switches to a grid with image previews, and remembers the choice in this browser', async () => {
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [folder, image], canEdit: true },
    })
    await page.getByTestId('drive-view-grid').click()
    await expect.element(page.getByTestId('drive-grid')).toBeInTheDocument()
    await expect
      .element(page.getByTestId('drive-thumb'))
      .toHaveAttribute('src', `/api/drive/files/i1/content?thumb=1&v=${Date.parse(at)}`)
    expect(page.getByTestId('drive-row').elements()).toHaveLength(2)
    expect(localStorage.getItem('drive-view')).toBe('grid')
    await expect
      .element(page.getByTestId('drive-view-grid'))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('previews text files in the grid: the opening lines of a document, the first rows of a table', async () => {
    const base = {
      parentId: null,
      ownerId: 'u1',
      updatedAt: at,
      trashedAt: null,
      size: 64,
      canEdit: true,
      canManage: true,
    }
    const notes = {
      ...base,
      type: 'file' as const,
      id: 'n1',
      name: 'notes.md',
      mime: 'text/markdown',
    }
    const budget = {
      ...base,
      type: 'file' as const,
      id: 'b1',
      name: 'budget.csv',
      mime: 'text/csv',
    }
    api.readText.mockImplementation(async (id: string) =>
      id === 'n1'
        ? { content: '# Plan\nShip the drive previews.' }
        : { content: 'item,cost\npaper,12\n' },
    )
    localStorage.setItem('drive-view', 'grid')
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [notes, budget], canEdit: true },
    })
    const previews = page.getByTestId('drive-text-preview')
    await expect.element(previews.nth(0)).toHaveAttribute('data-state', 'ready')
    await expect.element(previews.nth(0)).toHaveTextContent('Ship the drive previews.')
    await expect.element(previews.nth(1)).toHaveAttribute('data-state', 'ready')
    expect(previews.nth(1).element().querySelectorAll('td')[2]?.textContent).toBe('paper')
    expect(api.readText).toHaveBeenCalledWith('n1')
    expect(api.readText).toHaveBeenCalledWith('b1')
  })

  it('keeps the kind icon when a text file cannot be read', async () => {
    const notes = {
      type: 'file' as const,
      id: 'n2',
      name: 'notes.md',
      parentId: null,
      ownerId: 'u1',
      updatedAt: at,
      trashedAt: null,
      size: 64,
      canEdit: true,
      canManage: true,
    }
    api.readText.mockRejectedValue(new Error('gone'))
    localStorage.setItem('drive-view', 'grid')
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [notes], canEdit: true },
    })
    await expect
      .element(page.getByTestId('drive-text-preview'))
      .toHaveAttribute('data-state', 'failed')
  })

  it('opens in the view this browser last used', async () => {
    localStorage.setItem('drive-view', 'grid')
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [folder], canEdit: true },
    })
    await expect.element(page.getByTestId('drive-grid')).toBeInTheDocument()
  })

  it('an empty folder offers New folder and Upload; a read-only one only says it is empty', async () => {
    const editable = render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f1',
        items: [],
        canEdit: true,
        emptyText: 'This folder is empty.',
      },
    })
    await expect.element(page.getByTestId('drive-empty')).toHaveTextContent('This folder is empty.')
    await expect.element(page.getByTestId('drive-empty-new-folder')).toBeInTheDocument()
    await expect.element(page.getByTestId('drive-empty-upload')).toBeInTheDocument()
    editable.unmount()

    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f1',
        items: [],
        canEdit: false,
        showToolbar: false,
        emptyText: 'Nothing.',
      },
    })
    await expect.element(page.getByTestId('drive-empty')).toHaveTextContent('Nothing.')
    expect(page.getByTestId('drive-empty-upload').elements()).toHaveLength(0)
  })

  it('dragging files over the pane shows where they will upload', async () => {
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f1',
        path: [{ id: 'f1', name: 'Projects' }],
        items: [],
        canEdit: true,
      },
    })
    const pane = page.getByTestId('drive-browser').element()
    const files = new DataTransfer()
    files.items.add(new File(['x'], 'a.txt'))
    pane.dispatchEvent(
      new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: files }),
    )
    await expect
      .element(page.getByTestId('drive-drop-overlay'))
      .toHaveTextContent('Drop to upload to Projects')
    pane.dispatchEvent(
      new DragEvent('dragleave', { bubbles: true, cancelable: true, dataTransfer: files }),
    )
    await expect.element(page.getByTestId('drive-drop-overlay')).not.toBeInTheDocument()
  })

  it('Archive is offered on what you may edit; it hides the item from this view and says where to find it', async () => {
    api.archive.mockResolvedValue({ ...folder, archivedAt: at })
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [folder, image], canEdit: true },
    })
    // The image is view-only: no Archive for it.
    expect(page.getByTestId('drive-archive').elements()).toHaveLength(1)
    await page.getByRole('button', { name: 'Archive Projects' }).click()
    expect(api.archive).toHaveBeenCalledWith(expect.objectContaining({ type: 'folder', id: 'f1' }))
    await expect
      .element(page.getByTestId('drive-notice'))
      .toHaveTextContent('Archived “Projects”. Find it under Archived.')
    // Only the listing (and the storage figure) reload, not the whole page.
    expect(invalidateMock).toHaveBeenCalledWith('drive:listing')
    expect(invalidateAllMock).not.toHaveBeenCalled()
  })

  it('search results mark archived items and offer Unarchive instead of Archive', async () => {
    const archivedFolder = { ...folder, archivedAt: at, inArchive: true }
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        items: [],
        results: [archivedFolder, { ...image, inArchive: false }],
        query: 'p',
        canEdit: true,
      },
    })
    expect(page.getByTestId('drive-archived-badge').elements()).toHaveLength(1)
    await expect
      .element(page.getByRole('button', { name: 'Unarchive Projects' }))
      .toBeInTheDocument()
    expect(page.getByTestId('drive-archive').elements()).toHaveLength(0)
  })

  it('a folder created in this view takes files dropped from the desktop at once (no reload)', async () => {
    api.createFolder.mockResolvedValue(newFolder)
    send.mockResolvedValue({
      uploaded: [{ ...image, id: 'a1', name: 'a.txt', outcome: 'created' }],
      errors: [],
      conflicts: [],
    })
    const view = render(DriveBrowser, {
      props: { company: null, folderId: null, items: [image], canEdit: true },
    })
    // invalidate(drive:listing) brings the new listing, as the page's load would.
    invalidateMock.mockImplementation(async () => {
      view.rerender({ folderId: null, items: [newFolder, image], canEdit: true })
    })
    await page.getByTestId('drive-new-folder-button').click()
    await page.getByTestId('drive-name-input').fill('Fresh')
    await page.getByTestId('drive-name-save').click()
    expect(api.createFolder).toHaveBeenCalledWith(null, 'Fresh')
    await expect
      .element(page.getByTestId('drive-row').first())
      .toHaveAttribute('data-name', 'Fresh')

    const target = rowNamed('Fresh')
    const files = desktopFiles('a.txt')
    fire(target, 'dragenter', files)
    fire(target, 'dragover', files)
    await expect
      .element(page.getByTestId('drive-drop-overlay'))
      .toHaveTextContent('Drop to upload to Fresh')
    fire(target, 'drop', files)
    await expect.poll(() => send.mock.calls.length).toBe(1)
    expect(send.mock.calls[0]![0]).toBe('f-new')
    expect((send.mock.calls[0]![1] as File).name).toBe('a.txt')
    await expect
      .element(page.getByTestId('drive-upload-note'))
      .toHaveTextContent('Uploaded 1 file to Fresh.')
  })

  it('New → Spreadsheet (.xlsx) creates an empty workbook here (drive.create_document kind xlsx) and opens it', async () => {
    api.createDocument.mockResolvedValue({ ...image, id: 'x1', name: 'Forecast.xlsx' })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [image],
        canEdit: true,
      },
    })
    await page.getByTestId('drive-new').click()
    await expect
      .element(page.getByTestId('drive-new-spreadsheet'))
      .toHaveTextContent('Spreadsheet (.xlsx)')
    await page.getByTestId('drive-new-spreadsheet').click()
    await expect.element(page.getByTestId('drive-name-dialog')).toHaveTextContent('New spreadsheet')
    await expect.element(page.getByTestId('drive-name-input')).toHaveValue('Untitled spreadsheet')
    await page.getByTestId('drive-name-input').fill('Forecast')
    await page.getByTestId('drive-name-save').click()
    expect(api.createDocument).toHaveBeenCalledWith('f0', 'xlsx', 'Forecast')
    await expect.poll(() => gotoMock.mock.calls.at(-1)?.[0]).toBe('/drive/file/x1')
  })

  it('files dropped on the pane but not on a folder still upload here', async () => {
    send.mockResolvedValue({
      uploaded: [{ ...image, outcome: 'created' }],
      errors: [],
      conflicts: [],
    })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [folder, image],
        canEdit: true,
      },
    })
    const files = desktopFiles('b.txt')
    fire(rowNamed('mood.png'), 'dragenter', files)
    fire(rowNamed('mood.png'), 'dragover', files)
    await expect
      .element(page.getByTestId('drive-drop-overlay'))
      .toHaveTextContent('Drop to upload to Top')
    fire(rowNamed('mood.png'), 'drop', files)
    await expect.poll(() => send.mock.calls.length).toBe(1)
    expect(send.mock.calls[0]![0]).toBe('f0')
  })

  it('a Drive item dragged onto a folder (also one created in this view) moves into it', async () => {
    api.move.mockResolvedValue({ ...image, parentId: 'f-new' })
    const editableImage = { ...image, canEdit: true }
    const view = render(DriveBrowser, {
      props: { company: null, folderId: null, items: [editableImage], canEdit: true },
    })
    view.rerender({ folderId: null, items: [newFolder, editableImage], canEdit: true })
    await expect
      .element(page.getByTestId('drive-row').first())
      .toHaveAttribute('data-name', 'Fresh')
    const source = rowNamed('mood.png')
    expect(source.getAttribute('draggable')).toBe('true')
    const data = new DataTransfer()
    fire(source, 'dragstart', data)
    fire(rowNamed('Fresh'), 'dragenter', data)
    fire(rowNamed('Fresh'), 'dragover', data)
    await expect
      .element(page.getByTestId('drive-drop-target'))
      .toHaveAttribute('data-name', 'Fresh')
    // Moving within Drive is not an upload.
    expect(page.getByTestId('drive-drop-overlay').elements()).toHaveLength(0)
    fire(rowNamed('Fresh'), 'drop', data)
    await expect.poll(() => api.move.mock.calls.length).toBe(1)
    expect(api.move).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'file', id: 'i1' }),
      'f-new',
    )
    expect(send).not.toHaveBeenCalled()
    await expect
      .element(page.getByTestId('drive-notice'))
      .toHaveTextContent('Moved “mood.png” to Fresh.')
  })

  it('what the viewer may not edit cannot be dragged, nor dropped onto', async () => {
    const viewOnlyFolder = { ...folder, id: 'f9', name: 'Theirs', canEdit: false }
    render(DriveBrowser, {
      props: { company: null, folderId: null, items: [viewOnlyFolder, image], canEdit: true },
    })
    expect(rowNamed('mood.png').getAttribute('draggable')).not.toBe('true')
    const files = desktopFiles('c.txt')
    fire(rowNamed('Theirs'), 'dragenter', files)
    fire(rowNamed('Theirs'), 'dragover', files)
    // The drop goes to the current view, not into the read-only folder.
    await expect
      .element(page.getByTestId('drive-drop-overlay'))
      .toHaveTextContent('Drop to upload to My drive')
  })

  it('Upload ▾ Folder… recreates the folder tree here and uploads each file into its folder, with progress', async () => {
    let n = 0
    api.createFolder.mockImplementation(async (_parent: string | null, name: string) => ({
      ...folder,
      id: `d${++n}`,
      name,
    }))
    let release!: () => void
    const held = new Promise<void>((ok) => (release = ok))
    send.mockImplementation(
      async (
        _folderId: string | null,
        f: File,
        _mode: string,
        progress: (l: number, t: number) => void,
      ) => {
        if (f.name === 'b.txt') {
          progress(1, 2)
          await held
        }
        return {
          uploaded: [{ ...image, id: `u-${f.name}`, name: f.name, outcome: 'created' }],
          errors: [],
          conflicts: [],
        }
      },
    )
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [],
        canEdit: true,
      },
    })
    await page.getByTestId('drive-upload-more').click()
    await expect.element(page.getByTestId('drive-upload-folder')).toBeInTheDocument()
    const input = page.getByTestId('drive-upload-folder-input').element() as HTMLInputElement
    expect(input.webkitdirectory).toBe(true)
    const picked = [
      ['a.txt', 'Trip/a.txt'],
      ['b.txt', 'Trip/day 2/b.txt'],
    ].map(([name, rel]) => {
      const f = new File(['xx'], name!)
      Object.defineProperty(f, 'webkitRelativePath', { value: rel })
      return f
    })
    Object.defineProperty(input, 'files', { value: picked, configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))

    await expect
      .element(page.getByTestId('drive-upload-summary'))
      .toHaveTextContent('1 of 2 uploaded')
    const b = page
      .getByTestId('drive-upload-job')
      .elements()
      .find((el) => el.getAttribute('data-name') === 'b.txt')!
    expect(b.getAttribute('data-status')).toBe('uploading')
    expect(b.textContent).toContain('Trip/day 2/b.txt')
    expect(b.textContent).toContain('50 %')
    // The folder that landed here shows up at once.
    await expect.element(page.getByTestId('drive-row').first()).toHaveAttribute('data-name', 'Trip')
    release()
    await expect
      .element(page.getByTestId('drive-upload-note'))
      .toHaveTextContent('Uploaded 2 files in 2 folders.')
    await expect
      .element(page.getByTestId('drive-upload-summary'))
      .toHaveTextContent('2 of 2 uploaded')
    expect(api.createFolder.mock.calls).toEqual([
      ['f0', 'Trip'],
      ['d1', 'day 2'],
    ])
    expect(send.mock.calls.map(([id, f]) => [id, (f as File).name])).toEqual([
      ['d1', 'a.txt'],
      ['d2', 'b.txt'],
    ])
    await expect
      .poll(() => invalidateMock.mock.calls.map(([k]) => k))
      .toEqual(['drive:listing', 'drive:storage'])
    expect(invalidateAllMock).not.toHaveBeenCalled()
  })

  it('a folder dropped from the desktop onto a folder row lands inside it; what didn’t upload is listed by path', async () => {
    let n = 0
    api.createFolder.mockImplementation(async (_parent: string | null, name: string) => ({
      ...folder,
      id: `d${++n}`,
      name,
    }))
    send.mockImplementation(async (_folderId: string | null, f: File) =>
      f.name === 'huge.bin'
        ? {
            uploaded: [],
            errors: ['“huge.bin” is 120 MB; files can be at most 100 MB.'],
            conflicts: [],
          }
        : { uploaded: [{ ...image, name: f.name, outcome: 'created' }], errors: [], conflicts: [] },
    )
    const kid = (name: string) =>
      ({
        isFile: true,
        isDirectory: false,
        name,
        file: (ok: (f: File) => void) => ok(new File(['x'], name)),
      }) as unknown as FileSystemEntry
    const tree = {
      isFile: false,
      isDirectory: true,
      name: 'Photos',
      createReader: () => {
        let read = false
        return {
          readEntries: (ok: (e: FileSystemEntry[]) => void) => {
            ok(read ? [] : [kid('one.jpg'), kid('huge.bin')])
            read = true
          },
        }
      },
    }
    // The browser hands a dropped folder over as a directory entry.
    const original = DataTransferItem.prototype.webkitGetAsEntry
    DataTransferItem.prototype.webkitGetAsEntry = function () {
      return tree as unknown as FileSystemEntry
    }
    try {
      render(DriveBrowser, {
        props: { company: null, folderId: null, items: [folder], canEdit: true },
      })
      const data = desktopFiles('Photos')
      fire(rowNamed('Projects'), 'dragenter', data)
      fire(rowNamed('Projects'), 'dragover', data)
      await expect.element(page.getByTestId('drive-drop-target')).toHaveTextContent('Upload here')
      fire(rowNamed('Projects'), 'drop', data)
      await expect
        .element(page.getByTestId('drive-upload-note'))
        .toHaveTextContent('Uploaded 1 file in 1 folder to Projects.')
    } finally {
      DataTransferItem.prototype.webkitGetAsEntry = original
    }
    expect(api.createFolder).toHaveBeenCalledWith('f1', 'Photos')
    expect(send.mock.calls.map(([id, f]) => [id, (f as File).name])).toEqual([
      ['d1', 'one.jpg'],
      ['d1', 'huge.bin'],
    ])
    await expect
      .element(page.getByTestId('drive-upload-summary'))
      .toHaveTextContent('1 of 2 uploaded · 1 not uploaded')
    const huge = page
      .getByTestId('drive-upload-job')
      .elements()
      .find((el) => el.getAttribute('data-name') === 'huge.bin')!
    expect(huge.getAttribute('data-status')).toBe('failed')
    expect(huge.textContent).toContain('Photos/huge.bin')
    expect(huge.textContent).toContain('“huge.bin” is 120 MB; files can be at most 100 MB.')
  })

  it('uploading a name that is already here asks first: Replace sends it as a new version, Cancel leaves the next one out (bug f45acdef)', async () => {
    send.mockImplementation(async (_folderId: string | null, f: File, onConflict: string) => {
      if (onConflict === 'fail' && f.name !== 'new.txt')
        return {
          uploaded: [],
          errors: [],
          conflicts: [
            {
              name: f.name,
              error: `“${f.name}” already exists in Top.`,
              existing: { ...image, id: `old-${f.name}`, name: f.name },
            },
          ],
        }
      return {
        uploaded: [
          { ...image, name: f.name, outcome: onConflict === 'replace' ? 'replaced' : 'created' },
        ],
        errors: [],
        conflicts: [],
      }
    })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [],
        canEdit: true,
      },
    })
    const input = page.getByTestId('drive-upload-input').element() as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: ['mood.png', 'new.txt', 'plan.md'].map((n) => new File(['x'], n)),
      configurable: true,
    })
    input.dispatchEvent(new Event('change', { bubbles: true }))

    const dialog = page.getByTestId('drive-upload-conflict')
    await expect.element(dialog).toHaveTextContent('“mood.png” already exists in Top.')
    await page.getByTestId('drive-upload-conflict-replace').click()
    await expect.element(dialog).toHaveTextContent('“plan.md” already exists in Top.')
    await page.getByTestId('drive-upload-conflict-cancel').click()
    await expect
      .element(page.getByTestId('drive-upload-note'))
      .toHaveTextContent(
        'Uploaded 1 file. Replaced 1 file with a new version (the old one stays in its history). Left out 1 file already there.',
      )
    // Three at once: the clashes wait for their answers, new.txt doesn't wait for them.
    expect(send.mock.calls.map(([id, f, mode]) => [id, (f as File).name, mode])).toEqual([
      ['f0', 'mood.png', 'fail'],
      ['f0', 'new.txt', 'fail'],
      ['f0', 'plan.md', 'fail'],
      ['f0', 'mood.png', 'replace'],
    ])
    expect(page.getByTestId('drive-upload-conflict').elements()).toHaveLength(0)
  })

  it('a file opened as an upload batch settles still opens: the listing refresh waits until that navigation has landed', async () => {
    // SvelteKit lets an invalidation started during a navigation take over and drops the navigation:
    // the release-gate e2e opened a PDF right after "Uploaded 3 files." and stayed on the listing.
    send.mockResolvedValue({
      uploaded: [{ ...image, id: 'p1', name: 'notes.pdf', outcome: 'created' }],
      errors: [],
      conflicts: [],
    })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [],
        canEdit: true,
      },
    })
    // A navigation from this listing is underway (held here) when the batch's refresh is due.
    let land!: () => void
    const complete = new Promise<void>((ok) => (land = ok))
    const onBeforeNavigate = beforeNavigateMock.mock.calls[0]![0] as (nav: unknown) => void
    onBeforeNavigate({
      type: 'link',
      willUnload: false,
      from: null,
      to: null,
      complete,
      cancel: () => {},
    })
    const input = page.getByTestId('drive-upload-input').element() as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'notes.pdf')],
      configurable: true,
    })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await expect
      .element(page.getByTestId('drive-upload-note'))
      .toHaveTextContent('Uploaded 1 file.')
    // Past the refresh's 250 ms wait: nothing invalidated while the navigation loads.
    await new Promise((r) => setTimeout(r, 600))
    expect(invalidateMock).not.toHaveBeenCalled()
    land()
    await expect
      .poll(() => invalidateMock.mock.calls.map(([k]) => k))
      .toEqual(['drive:listing', 'drive:storage'])
  })

  it('a navigation that fails or is dropped no longer holds the listing refresh', async () => {
    send.mockResolvedValue({
      uploaded: [{ ...image, id: 'p2', name: 'plan.pdf', outcome: 'created' }],
      errors: [],
      conflicts: [],
    })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: 'f0',
        path: [{ id: 'f0', name: 'Top' }],
        items: [],
        canEdit: true,
      },
    })
    let drop!: (err: Error) => void
    const complete = new Promise<void>((_ok, no) => (drop = no))
    const onBeforeNavigate = beforeNavigateMock.mock.calls[0]![0] as (nav: unknown) => void
    onBeforeNavigate({
      type: 'link',
      willUnload: false,
      from: null,
      to: null,
      complete,
      cancel: () => {},
    })
    const input = page.getByTestId('drive-upload-input').element() as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 'plan.pdf')],
      configurable: true,
    })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await expect
      .element(page.getByTestId('drive-upload-note'))
      .toHaveTextContent('Uploaded 1 file.')
    drop(new Error('navigation aborted'))
    await expect
      .poll(() => invalidateMock.mock.calls.map(([k]) => k))
      .toEqual(['drive:listing', 'drive:storage'])
  })
})

describe('drive-browser: unified overview origins and filter pills', () => {
  type OverviewListed = DriveItem & {
    canEdit: boolean
    canManage: boolean
    origin: DriveOrigin
    originLabel: string
  }

  const overviewItems: OverviewListed[] = [
    {
      ...folder,
      id: 'f-mine',
      name: 'Projects',
      origin: 'mine',
      originLabel: 'My drive',
    },
    {
      ...image,
      id: 'd-mine',
      name: 'notes.md',
      mime: 'text/markdown',
      canEdit: true,
      canManage: true,
      origin: 'mine',
      originLabel: 'My drive',
    },
    {
      ...folder,
      id: 'f-shared',
      name: 'Team',
      ownerId: 'u2',
      canEdit: false,
      canManage: false,
      origin: 'shared',
      originLabel: 'Shared with me',
    },
    {
      ...folder,
      id: 'f-msg',
      name: '#general',
      ownerId: 'messages',
      canEdit: true,
      canManage: false,
      origin: 'messages',
      originLabel: 'Messages',
    },
    {
      ...folder,
      id: 'f-gh',
      name: 'GitHub',
      ownerId: 'repos',
      canEdit: false,
      canManage: false,
      origin: 'source',
      originLabel: 'GitHub',
    },
  ]

  const overviewDescribe = {
    'folder:f-mine': { ownerName: 'Ada Owner', shared: false, readOnlyFrom: null },
    'file:d-mine': { ownerName: 'Ada Owner', shared: false, readOnlyFrom: null },
    'folder:f-shared': { ownerName: 'Ben Member', shared: null, readOnlyFrom: null },
    'folder:f-msg': { ownerName: 'Messages', shared: null, readOnlyFrom: null },
    'folder:f-gh': { ownerName: 'GitHub', shared: false, readOnlyFrom: 'GitHub' },
  }

  beforeEach(() => {
    localStorage.clear()
    vi.resetAllMocks()
  })

  it('renders filter pills, color-coded origin badges in list and grid, and updates visible count', async () => {
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        root: { label: 'Overview', href: '/drive' },
        items: overviewItems,
        canEdit: true,
        describe: overviewDescribe,
      },
    })

    await expect.element(page.getByTestId('drive-filter-bar')).toBeInTheDocument()
    await expect
      .element(page.getByTestId('drive-filter-all'))
      .toHaveAttribute('aria-pressed', 'true')
    await expect.element(page.getByTestId('drive-filter-mine')).toBeInTheDocument()
    await expect.element(page.getByTestId('drive-filter-shared')).toBeInTheDocument()
    await expect.element(page.getByTestId('drive-filter-messages')).toBeInTheDocument()
    await expect.element(page.getByTestId('drive-filter-source-github')).toBeInTheDocument()
    await expect.element(page.getByTestId('drive-visible-count')).toHaveTextContent('5 items')

    const badges = page.getByTestId('drive-origin-badge')
    expect(badges.elements()).toHaveLength(5)
    expect(
      badges.elements().map((el) => [el.getAttribute('data-origin'), el.textContent?.trim()]),
    ).toEqual([
      ['mine', 'My drive'],
      ['mine', 'My drive'],
      ['shared', 'Shared with me'],
      ['messages', 'Messages'],
      ['source', 'GitHub'],
    ])

    await page.getByTestId('drive-filter-mine').click()
    await expect
      .element(page.getByTestId('drive-filter-mine'))
      .toHaveAttribute('aria-pressed', 'true')
    expect(
      page
        .getByTestId('drive-row')
        .elements()
        .map((el) => el.getAttribute('data-name')),
    ).toEqual(['Projects', 'notes.md'])
    await expect.element(page.getByTestId('drive-visible-count')).toHaveTextContent('2 of 5 items')

    await page.getByTestId('drive-type-file').click()
    await expect
      .element(page.getByTestId('drive-type-file'))
      .toHaveAttribute('aria-pressed', 'true')
    expect(
      page
        .getByTestId('drive-row')
        .elements()
        .map((el) => el.getAttribute('data-name')),
    ).toEqual(['notes.md'])
    await expect.element(page.getByTestId('drive-visible-count')).toHaveTextContent('1 of 5 items')

    await page.getByTestId('drive-type-all').click()
    await page.getByTestId('drive-filter-source-github').click()
    expect(
      page
        .getByTestId('drive-row')
        .elements()
        .map((el) => el.getAttribute('data-name')),
    ).toEqual(['GitHub'])
    await expect.element(page.getByTestId('drive-readonly-badge')).toHaveTextContent('Read-only')

    await page.getByTestId('drive-filter-all').click()
    expect(page.getByTestId('drive-row').elements()).toHaveLength(5)

    // Grid cards also display the origin badges.
    await page.getByTestId('drive-view-grid').click()
    await expect.element(page.getByTestId('drive-grid')).toBeInTheDocument()
    expect(
      page
        .getByTestId('drive-origin-badge')
        .elements()
        .map((el) => el.getAttribute('data-origin')),
    ).toEqual(['mine', 'mine', 'shared', 'messages', 'source'])
  })

  it('syncs initial origin prop without $effect, allows resetting empty filtered views, and follows rerenders', async () => {
    const sharedOnly = [overviewItems[2]!]
    const view = render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        root: { label: 'Overview', href: '/drive' },
        items: sharedOnly,
        canEdit: true,
        origin: 'mine',
      },
    })

    await expect.element(page.getByTestId('drive-filter-bar')).toBeInTheDocument()
    await expect
      .element(page.getByTestId('drive-filter-mine'))
      .toHaveAttribute('aria-pressed', 'true')
    await expect
      .element(page.getByTestId('drive-empty'))
      .toHaveTextContent('Nothing in My drive yet.')
    await page.getByTestId('drive-filter-reset').click()
    await expect
      .element(page.getByTestId('drive-filter-all'))
      .toHaveAttribute('aria-pressed', 'true')
    expect(
      page
        .getByTestId('drive-row')
        .elements()
        .map((el) => el.getAttribute('data-name')),
    ).toEqual(['Team'])

    await view.rerender({
      folderId: null,
      root: { label: 'Overview', href: '/drive' },
      items: overviewItems,
      canEdit: true,
      origin: 'shared',
    })
    await expect
      .element(page.getByTestId('drive-filter-shared'))
      .toHaveAttribute('aria-pressed', 'true')
    expect(
      page
        .getByTestId('drive-row')
        .elements()
        .map((el) => el.getAttribute('data-name')),
    ).toEqual(['Team'])
  })

  it('creates new folders and drops uploads into My drive from the overview', async () => {
    api.createFolder.mockResolvedValue({ ...folder, id: 'f-inbox', name: 'Inbox' })
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        root: { label: 'Overview', href: '/drive' },
        items: overviewItems,
        canEdit: true,
      },
    })

    const pane = page.getByTestId('drive-browser').element()
    fire(pane, 'dragenter', desktopFiles('a.txt'))
    await expect
      .element(page.getByTestId('drive-drop-overlay'))
      .toHaveTextContent('Drop to upload to My drive')
    fire(pane, 'dragleave', desktopFiles('a.txt'))

    await page.getByTestId('drive-new-folder-button').click()
    await page.getByTestId('drive-name-input').fill('Inbox')
    await page.getByTestId('drive-name-save').click()
    expect(api.createFolder).toHaveBeenCalledWith(null, 'Inbox')
  })

  it('keeps filter bar and origin badges hidden on non-overview listings', async () => {
    render(DriveBrowser, {
      props: {
        company: null,
        folderId: null,
        items: [folder, image],
        canEdit: true,
        describe: describe_,
      },
    })
    expect(page.getByTestId('drive-filter-bar').elements()).toHaveLength(0)
    expect(page.getByTestId('drive-origin-badge').elements()).toHaveLength(0)
  })
})

describe('drive-browser on a phone (wish 730c7a46)', () => {
  const long = (
    i: number,
  ): DriveItem & {
    canEdit: boolean
    canManage: boolean
    origin: DriveOrigin
    originLabel: string
  } => ({
    ...image,
    id: `cad-${i}`,
    name: `Angebot-CAD-Zeichnung-${i}-final.dwg`,
    mime: 'application/octet-stream',
    canEdit: true,
    canManage: true,
    origin: 'mine',
    originLabel: 'My drive',
  })
  /** A one-finger flick across `el` (touch events, as a phone sends them). */
  const flick = (el: Element, from: number, to: number) => {
    const at = (x: number) => new Touch({ identifier: 3, target: el, clientX: x, clientY: 200 })
    for (const [type, x] of [
      ['touchstart', from],
      ['touchmove', (from + to) / 2],
      ['touchend', to],
    ] as const) {
      const t = at(x)
      el.dispatchEvent(
        new TouchEvent(type, {
          touches: type === 'touchend' ? [] : [t],
          changedTouches: [t],
          bubbles: true,
          cancelable: true,
        }),
      )
    }
  }
  const overview = (items: DriveItem[]) => ({
    props: {
      company: null,
      folderId: null,
      root: { label: 'Overview', href: '/drive' },
      items,
      canEdit: true,
    },
  })

  beforeEach(async () => {
    localStorage.clear()
    vi.resetAllMocks()
    delete (globalThis as Record<symbol, unknown>)[DRIVE_UPLOADS_KEY]
    await page.viewport(390, 800)
  })

  it('the list scrolls sideways inside itself and the file name stays in view', async () => {
    render(DriveBrowser, overview([long(1), long(2)]))
    const scroller = page.getByTestId('drive-dropzone').element() as HTMLElement
    const name = page
      .getByRole('link', { name: 'Angebot-CAD-Zeichnung-1-final.dwg', exact: true })
      .element()
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
    // The name gets room of its own instead of being squeezed to nothing beside the badges and actions.
    expect(name.getBoundingClientRect().width).toBeGreaterThan(100)
    scroller.scrollLeft = scroller.scrollWidth
    await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0)
    const box = scroller.getBoundingClientRect()
    const shown = name.getBoundingClientRect()
    // Scrolled all the way to the actions, the checkbox and the name are still there (sticky).
    expect(shown.left).toBeGreaterThanOrEqual(box.left)
    expect(shown.left).toBeLessThan(box.left + 120)
  })

  /** The shell's page pane, 700px high: a size container that scrolls, the Drive layout's column in it. */
  const inPane = (width: number) => {
    const pane = document.createElement('div')
    pane.style.cssText = `container-type:inline-size;display:flex;flex-direction:column;overflow:hidden auto;width:${width}px;height:700px;position:relative`
    document.body.append(pane)
    return pane
  }
  const layout = '[data-testid="drive-browser"]{display:flex;flex-direction:column;position:relative}.sr-only,.relative{position:relative}'

  it('on a phone the page itself scrolls, so a finger anywhere on it moves the list (wish 76e3fc84); beside the rail only the list does', async () => {
    const sheet = document.createElement('style')
    sheet.textContent = layout
    document.head.append(sheet)
    const many = Array.from({ length: 60 }, (_, i) => long(i))
    const phone = inPane(374)
    const desk = inPane(900)
    try {
      const first = render(DriveBrowser, { ...overview(many), target: phone } as never)
      const inPhone = phone.querySelector<HTMLElement>('[data-testid="drive-dropzone"]')!
      expect(phone.scrollHeight).toBeGreaterThan(phone.clientHeight + 500)
      expect(inPhone.scrollHeight).toBe(inPhone.clientHeight)
      // A finger resting on a row before it scrolls must not pick the row up; this test's pointer is a mouse, so it may.
      expect(phone.querySelector('[data-testid="drive-row"]')!.getAttribute('draggable')).toBe('true')
      await first.unmount()
      render(DriveBrowser, { ...overview(many), target: desk } as never)
      const inDesk = desk.querySelector<HTMLElement>('[data-testid="drive-dropzone"]')!
      expect(inDesk.scrollHeight).toBeGreaterThan(inDesk.clientHeight + 500)
      expect(desk.scrollHeight).toBe(desk.clientHeight)
    } finally {
      sheet.remove()
      phone.remove()
      desk.remove()
    }
  })

  it('a sideways swipe on the list scrolls it; the shell only gets it when there is nothing left to scroll that way', async () => {
    const { container } = render(DriveBrowser, overview([long(1)]))
    // The shell's side-swipe (app-shell.svelte) on the page around the listing.
    const onswipe = vi.fn()
    const { sideSwipe } = await import('eigen-sdk/official/ui/test-doubles')
    const handle = sideSwipe(container as HTMLElement, { onswipe })
    try {
      const scroller = page.getByTestId('drive-dropzone').element() as HTMLElement
      const row = page.getByTestId('drive-row').element()
      // At its start: a swipe left scrolls the list on, so it is the list's.
      flick(row, 300, 60)
      expect(onswipe).not.toHaveBeenCalled()
      // Nothing to scroll back: a swipe right is the shell's (it opens the drawer).
      flick(row, 60, 300)
      expect(onswipe).toHaveBeenCalledWith('right')
      onswipe.mockClear()
      scroller.scrollLeft = scroller.scrollWidth
      await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0)
      flick(row, 60, 300)
      expect(onswipe).not.toHaveBeenCalled()
      flick(row, 300, 60)
      expect(onswipe).toHaveBeenCalledWith('left')
    } finally {
      if (handle) handle.destroy?.()
    }
  })

  it('"Sort loose files" stands out as the accent Button (the wish blue, wish a8561995; owner 2026-12-21: one coloured variant)', async () => {
    const { default: FolderSuggestions } = await import('./folder-suggestions.svelte')
    render(FolderSuggestions)
    const sort = page.getByTestId('drive-folder-suggestions-refresh')
    await expect.element(sort).toHaveClass(/(^|\s)bg-accent-wish(\s|$)/)
    await expect.element(sort).toHaveClass(/(^|\s)text-accent-wish-foreground(\s|$)/)
  })

  for (const width of [375, 820])
    it(`${width}px: the path and the view switch share a line, the search spans the next, then Upload and New`, async () => {
      await page.viewport(width, 800)
      render(DriveBrowser, {
        props: { ...overview([long(1)]).props, folderId: 'f1', path: [{ id: 'f1', name: 'Angebotszeichnungen_2026' }] },
      })
      await expect.element(page.getByTestId('drive-path')).toBeVisible()
      const toolbar = page.getByTestId('drive-toolbar').element() as HTMLElement
      const sheet = layoutSheet(toolbar)
      try {
        const rect = (el: Element) => el.getBoundingClientRect()
        const at = (id: string) => rect(page.getByTestId(id).element())
        const middle = (r: DOMRect) => (r.top + r.bottom) / 2
        const bar = rect(toolbar)
        const pad = parseFloat(getComputedStyle(toolbar).paddingLeft)
        const [left, right] = [bar.left + pad, bar.right - pad]
        const path = at('drive-path')
        const view = rect(page.getByTestId('drive-view-list').element().closest('[role="group"]')!)
        const search = at('drive-search')
        const upload = at('drive-upload-group')
        const create = at('drive-new')

        // Line 1: the folder at the left edge, the view switch at the right one.
        expect(middle(path)).toBeCloseTo(middle(view), 0)
        expect(path.left).toBeCloseTo(left, 0)
        expect(path.right).toBeLessThanOrEqual(view.left)
        expect(view.right).toBeCloseTo(right, 0)
        // A long folder name stays inside the path's part; on the iPad root and folder read on one line.
        const [root, folder] = [at('drive-path-root'), at('drive-path-crumb')]
        expect(folder.right).toBeLessThanOrEqual(path.right + 0.5)
        if (width >= 640) expect(middle(folder)).toBeCloseTo(middle(root), 0)
        // Line 2: the search alone, edge to edge.
        expect(search.top).toBeGreaterThanOrEqual(Math.max(path.bottom, view.bottom))
        expect(search.left).toBeCloseTo(left, 0)
        expect(search.right).toBeCloseTo(right, 0)
        // Line 3: Upload, then New (from sm up New folder comes first; on a phone it is New's first item).
        const newFolderButton = at('drive-new-folder-button')
        const first = width < 640 ? upload : newFolderButton
        if (width < 640) expect(newFolderButton.width).toBe(0)
        else expect(newFolderButton.right).toBeLessThanOrEqual(upload.left)
        expect(first.top).toBeGreaterThanOrEqual(search.bottom)
        expect(first.left).toBeCloseTo(left, 0)
        expect(middle(first)).toBeCloseTo(middle(upload), 0)
        expect(middle(upload)).toBeCloseTo(middle(create), 0)
        expect(upload.right).toBeLessThanOrEqual(create.left)
        expect(create.right).toBeLessThanOrEqual(right)
      } finally {
        sheet.remove()
      }
    })
})
