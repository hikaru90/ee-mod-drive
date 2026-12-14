import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import type { Thread } from 'eigen-sdk/official/office/xlsx/threads'
import CommentPanel from './comment-panel.svelte'

const thread: Thread = {
  id: 'c1',
  ref: 'B2',
  row: 1,
  col: 1,
  resolved: false,
  comments: [
    { id: 'c1', author: 'Bea Hidden', authorId: 'u-bea', at: '2026-12-01T09:00:00.000Z', text: 'Check this', mentions: [] },
    { id: 'c2', author: 'Ada Lovelace', authorId: 'u-ada', at: '2026-12-01T10:00:00.000Z', text: 'Done', mentions: [] },
    { id: 'c3', author: 'Outside Author', authorId: null, at: '2026-12-01T11:00:00.000Z', text: 'From Excel', mentions: [] },
  ],
}

const props = (hidden: readonly string[]) => ({
  sheet: 'Sheet1',
  activeRef: 'B2',
  editable: false,
  author: { id: 'u-ada', name: 'Ada Lovelace' },
  hidden,
  members: [],
  threads: [thread],
  notes: [],
  onjump: vi.fn(),
  onaddthread: vi.fn(async () => true),
  onreply: vi.fn(async () => true),
  oneditcomment: vi.fn(async () => true),
  onresolve: vi.fn(async () => true),
  ondeletecomment: vi.fn(async () => true),
  onsetnote: vi.fn(async () => true),
  ondeletenote: vi.fn(async () => true),
  onclose: vi.fn(),
})

describe('xlsx comment panel: privacy mode', () => {
  it('a comment by a member hidden from the viewer reads "Hidden person"; the rest keep the name the file records', async () => {
    render(CommentPanel, { props: props(['u-bea']) })
    const authors = page.getByTestId('xlsx-comment-author')
    await expect.element(authors.nth(0)).toHaveTextContent('Hidden person')
    await expect.element(authors.nth(1)).toHaveTextContent('Ada Lovelace')
    await expect.element(authors.nth(2)).toHaveTextContent('Outside Author')
    expect(document.body.textContent).not.toContain('Bea Hidden')
  })

  it('with nobody hidden (privacy mode off) every comment keeps the name the file records', async () => {
    render(CommentPanel, { props: props([]) })
    const authors = page.getByTestId('xlsx-comment-author')
    await expect.element(authors.nth(0)).toHaveTextContent('Bea Hidden')
    await expect.element(authors.nth(1)).toHaveTextContent('Ada Lovelace')
  })
})
