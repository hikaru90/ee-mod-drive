import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page, userEvent } from 'vitest/browser'
import type { NameHit } from '../client/api'
import DriveSearch from './drive-search.svelte'

const { gotoMock, searchNames } = vi.hoisted(() => ({ gotoMock: vi.fn(), searchNames: vi.fn() }))
vi.mock('$app/navigation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  goto: gotoMock,
  beforeNavigate: vi.fn(),
}))
vi.mock('$app/paths', () => ({ base: '', resolve: (path: string) => path }))
vi.mock('../client/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../client/api')>()
  return { ...real, driveApi: { ...real.driveApi, searchNames } }
})

const hit = (id: string, name: string, over: Partial<NameHit> = {}): NameHit => ({
  type: 'file',
  id,
  name,
  parentId: 'f1',
  ownerId: 'u1',
  updatedAt: '2026-11-04T10:00:00.000Z',
  trashedAt: null,
  mime: 'application/pdf',
  root: { label: 'My drive', href: '/drive' },
  path: [{ id: 'f1', name: 'Kunden' }],
  match: 'similar',
  ...over,
})
const field = () => page.getByTestId('drive-search')
const names = () => page.getByTestId('drive-search-suggestion').elements().map((e) => e.getAttribute('data-name'))

describe('drive search: suggestions while typing (wish fe4a12b1)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('asks once typing pauses and shows each match with its place; the field keeps the focus', async () => {
    searchNames.mockResolvedValue({ items: [hit('a', 'Rechnung Weber.pdf'), hit('b', 'Rechnungen', { type: 'folder', path: [] })] })
    render(DriveSearch, { onsubmit: vi.fn() })
    await userEvent.type(field(), 'Rechnugn')
    await expect.poll(names).toEqual(['Rechnung Weber.pdf', 'Rechnungen'])
    expect(searchNames.mock.lastCall![0]).toBe('Rechnugn')
    expect(searchNames.mock.calls.length).toBeLessThan(8)
    await expect.element(page.getByText('My drive / Kunden')).toBeVisible()
    await expect.element(field()).toHaveFocus()
    await expect.element(field()).toHaveAttribute('aria-expanded', 'true')
  })

  it('arrow keys mark a row and Enter opens it; Enter with none marked shows every result; Escape closes and keeps the words', async () => {
    const onsubmit = vi.fn()
    searchNames.mockResolvedValue({ items: [hit('a', 'Rechnung.pdf'), hit('b', 'Rechnungen', { type: 'folder' })] })
    render(DriveSearch, { onsubmit })
    await userEvent.type(field(), 'Rechnung')
    await expect.poll(names).toHaveLength(2)
    await userEvent.keyboard('{Escape}')
    await expect.poll(names).toHaveLength(0)
    await expect.element(field()).toHaveValue('Rechnung')
    await userEvent.keyboard('{ArrowDown}{ArrowDown}')
    await expect.poll(names).toHaveLength(2)
    const marked = page.getByTestId('drive-search-suggestion').nth(1)
    await expect.element(marked).toHaveAttribute('aria-selected', 'true')
    await expect.element(field()).toHaveAttribute('aria-activedescendant', marked.element().id)
    await userEvent.keyboard('{Enter}')
    expect(gotoMock).toHaveBeenCalledWith('/drive/folder/b')
    expect(onsubmit).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    expect(onsubmit).toHaveBeenCalledTimes(1)
  })

  it('a click opens the item in the app; the last row shows every result', async () => {
    const onsubmit = vi.fn()
    searchNames.mockResolvedValue({ items: [hit('a', 'Rechnung.pdf')] })
    render(DriveSearch, { onsubmit })
    await userEvent.type(field(), 'Rech')
    await page.getByTestId('drive-search-suggestion').click()
    expect(gotoMock).toHaveBeenCalledWith('/drive/file/a')
    await userEvent.type(field(), 'n')
    await page.getByTestId('drive-search-all').click()
    expect(onsubmit).toHaveBeenCalledTimes(1)
  })

  it('a slow answer to earlier words never replaces the newer one', async () => {
    let late: (v: unknown) => void = () => {}
    searchNames.mockImplementation((q: string) =>
      q === 'Ver' ? new Promise((r) => (late = r)) : Promise.resolve({ items: [hit('n', 'Vertrag.pdf')] }),
    )
    render(DriveSearch, { onsubmit: vi.fn() })
    await userEvent.fill(field(), 'Ver')
    await expect.poll(() => searchNames.mock.calls.length).toBe(1)
    await userEvent.fill(field(), 'Vertag')
    await expect.poll(names).toEqual(['Vertrag.pdf'])
    expect((searchNames.mock.calls[0]![1] as AbortSignal).aborted).toBe(true)
    late({ items: [hit('o', 'Veraltet.pdf')] })
    await new Promise((r) => setTimeout(r, 50))
    expect(names()).toEqual(['Vertrag.pdf'])
  })

  it('says when nothing is similar, and shows a failure instead of hiding it', async () => {
    searchNames.mockResolvedValueOnce({ items: [] })
    render(DriveSearch, { onsubmit: vi.fn() })
    await userEvent.fill(field(), 'Zugspitze')
    await expect.element(page.getByText('No name like “Zugspitze”')).toBeVisible()
    searchNames.mockRejectedValueOnce(new Error('The server is not answering.'))
    await userEvent.fill(field(), 'Zugspitz')
    await expect.element(page.getByText('The server is not answering.')).toBeVisible()
  })
})
