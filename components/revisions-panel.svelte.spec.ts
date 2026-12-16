import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import type { Revision } from '../client/api'
import RevisionsPanel from './revisions-panel.svelte'

// The full module (the UI kit re-exports more of it), with this spec's spies over it.
vi.mock('$app/navigation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  goto: vi.fn(),
  invalidateAll: vi.fn(),
}))
// The read-only Markdown/CSV views are not used for office files.
vi.mock('./csv-editor.svelte', () => ({ default: () => undefined }))
vi.mock('./markdown-editor.svelte', () => ({ default: () => undefined }))

const revisions: Revision[] = [
  { id: 'r2', fileId: 'f1', size: 2048, authorId: 'u1', createdAt: '2026-11-20T12:05:00.000Z' },
  { id: 'r1', fileId: 'f1', size: 1024, authorId: 'u1', createdAt: '2026-11-20T10:00:00.000Z' },
]

describe('revisions panel: office files', () => {
  it('each version downloads as that file; an earlier one can be restored', async () => {
    const onrestore = vi.fn(async () => undefined)
    render(RevisionsPanel, {
      props: {
        fileId: 'f1',
        kind: 'office',
        revisions,
        authors: { u1: 'Ada Owner' },
        canRestore: true,
        onrestore,
      },
    })
    const downloads = page.getByTestId('drive-revision-download')
    await expect
      .element(downloads.first())
      .toHaveAttribute('href', '/api/drive/files/f1/content?revision=r2')
    await expect
      .element(downloads.nth(1))
      .toHaveAttribute('href', '/api/drive/files/f1/content?revision=r1')
    expect(page.getByTestId('drive-revision-view').elements()).toHaveLength(0)
    // Only the earlier version offers Restore (the newest is the current one).
    expect(page.getByTestId('drive-revision-restore').elements()).toHaveLength(1)
    await page.getByTestId('drive-revision-restore').click()
    expect(onrestore).toHaveBeenCalledWith('r1')
  })

  it('without edit rights there is no Restore', async () => {
    render(RevisionsPanel, {
      props: {
        fileId: 'f1',
        kind: 'office',
        revisions,
        authors: {},
        canRestore: false,
        onrestore: vi.fn(),
      },
    })
    await expect.element(page.getByTestId('drive-revision-download').first()).toBeVisible()
    expect(page.getByTestId('drive-revision-restore').elements()).toHaveLength(0)
  })
})

// Contribute d046cd3f: keeping revisions switchable, the diff visible, an AI summary on request.
describe('revisions panel: on/off, changes and their summary', () => {
  function stubDrive() {
    const calls: Array<{ url: string; body: unknown }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const body = init?.body ? JSON.parse(String(init.body)) : null
        calls.push({ url, body })
        if (url === '/api/drive/files/f1/revisions')
          return Response.json({ revisions, keepRevisions: true })
        if (url === '/api/drive/files/f1/revisions/keep')
          return Response.json({ keepRevisions: body.keep })
        if (url.startsWith('/api/drive/files/f1/revisions/changes?'))
          return Response.json({
            added: 1,
            removed: 1,
            text: '',
            parts: [
              { op: 'remove', text: 'Launch in May' },
              { op: 'add', text: 'Launch in June' },
            ],
          })
        if (url === '/api/drive/files/f1/revisions/changes')
          return Response.json({ summary: 'The launch moved to June.', unchanged: false })
        return Response.json({ error: `unexpected ${url}` }, { status: 500 })
      }),
    )
    return calls
  }

  it('switches keeping revisions off', async () => {
    const calls = stubDrive()
    render(RevisionsPanel, {
      props: {
        fileId: 'f1',
        kind: 'markdown',
        revisions,
        authors: {},
        canRestore: true,
        onrestore: vi.fn(),
      },
    })
    const keep = page.getByTestId('drive-revisions-keep')
    await expect.element(keep).toBeChecked()
    await keep.click()
    await expect.element(page.getByTestId('drive-revisions-off')).toBeVisible()
    expect(calls.find((c) => c.url.endsWith('/keep'))?.body).toEqual({ keep: false })
    vi.unstubAllGlobals()
  })

  it('shows what changed against the version before, and the AI summary on request', async () => {
    const calls = stubDrive()
    render(RevisionsPanel, {
      props: {
        fileId: 'f1',
        kind: 'markdown',
        revisions,
        authors: {},
        canRestore: false,
        onrestore: vi.fn(),
      },
    })
    // The oldest version has nothing before it.
    expect(page.getByTestId('drive-revision-changes').elements()).toHaveLength(1)
    await page.getByTestId('drive-revision-changes').click()
    expect(calls.some((c) => c.url === '/api/drive/files/f1/revisions/changes?from=r1&to=r2')).toBe(
      true,
    )
    await expect
      .element(page.getByTestId('drive-revision-diff'))
      .toHaveTextContent(/Launch in May.*Launch in June/)
    await page.getByTestId('drive-revision-summarize').click()
    await expect
      .element(page.getByTestId('drive-revision-summary'))
      .toHaveTextContent('The launch moved to June.')
    expect(page.getByTestId('drive-revisions-keep').elements()).toHaveLength(0)
    vi.unstubAllGlobals()
  })
})

describe('revisions panel: comparing two versions of a design', () => {
  const props = (compare: 'image' | 'pdf') => ({
    fileId: 'f1',
    kind: 'office' as const,
    revisions,
    authors: { u1: 'Ada Owner' },
    canRestore: false,
    onrestore: vi.fn(),
    compare,
  })

  it('an image: tick two → side by side (older first), then the slider overlay', async () => {
    render(RevisionsPanel, { props: props('image') })
    const compare = page.getByTestId('drive-revision-compare')
    await expect.element(compare).toBeDisabled()
    await page.getByTestId('drive-revision-pick').first().click()
    await page.getByTestId('drive-revision-pick').nth(1).click()
    await compare.click()
    const imgs = page.getByTestId('drive-compare-side-by-side').getByRole('img')
    await expect.element(imgs.first()).toHaveAttribute('src', '/api/drive/files/f1/content?revision=r1&inline=1')
    await expect.element(imgs.nth(1)).toHaveAttribute('src', '/api/drive/files/f1/content?revision=r2&inline=1')
    await page.getByTestId('drive-compare-slider').click()
    await expect.element(page.getByTestId('drive-compare-overlay')).toBeVisible()
    await expect.element(page.getByTestId('drive-compare-range')).toHaveValue('50')
  })

  it('a PDF: the two versions open side by side in the viewer, no slider', async () => {
    render(RevisionsPanel, { props: props('pdf') })
    await page.getByTestId('drive-revision-pick').first().click()
    await page.getByTestId('drive-revision-pick').nth(1).click()
    await page.getByTestId('drive-revision-compare').click()
    const frames = page.getByTestId('drive-compare-side-by-side').getByTitle(/2026/)
    expect(frames.elements()).toHaveLength(2)
    expect(page.getByTestId('drive-compare-slider').elements()).toHaveLength(0)
  })

  it('without compare there is nothing to tick', async () => {
    render(RevisionsPanel, { props: { ...props('image'), compare: null } })
    await expect.element(page.getByTestId('drive-revision-download').first()).toBeVisible()
    expect(page.getByTestId('drive-revision-pick').elements()).toHaveLength(0)
  })
})
