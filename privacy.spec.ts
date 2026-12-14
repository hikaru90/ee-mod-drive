import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { diskBlobStore } from 'eigen-sdk/official/test-kernel'
import { memoryEditLockStore } from './locks'
import { memoryDriveAccess, memoryPrivacyView } from './memory-access'
import { createDriveService, type Actor } from './service'
import { maskComments } from './sheet-comment-tools'
import { memoryDriveStore } from './store'

/**
 * Privacy mode (the core's rule, through access.privacy): wherever Drive shows people to people —
 * share targets, owner/archiver/editor/author names — a hidden member is left out of people lists
 * and reads "Hidden person" on content, and no address is given; off, everything reads as before.
 */

const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})

const ada: Actor = { kind: 'user', userId: 'ada' }
const bob: Actor = { kind: 'user', userId: 'bob' }
const cy: Actor = { kind: 'user', userId: 'cy' }
const text = (s: string) => new TextEncoder().encode(s)

async function setup(privacy: { on: boolean; shown?: string[] }) {
  const dir = await mkdtemp(join(tmpdir(), 'drive-privacy-'))
  dirs.push(dir)
  const access = memoryDriveAccess({
    users: {
      ada: { role: 'owner', name: 'Ada Owner' },
      bob: { role: 'member', name: 'Bob Hidden' },
      cy: { role: 'member', name: '' },
      'cw-1': { role: 'member', name: 'Robo Helper', kind: 'coworker' },
    },
    // Shown: ada and cy (nameless). Bob is hidden from everyone but himself; the co-worker never is.
    privacy,
  })
  const drive = createDriveService({
    store: memoryDriveStore(),
    blobs: diskBlobStore(dir, Buffer.alloc(32, 7)),
    access,
    maxUploadBytes: 1 << 20,
    locks: memoryEditLockStore(),
  })
  // Bob's file, shared with the company so Ada and Cy see it.
  const file = await drive.upload(bob, null, { name: 'plan.md', bytes: text('# Plan'), mime: null }, 'fail')
  await drive.setGrants(bob, 'file', file.id, [
    { subject: { kind: 'user', userId: 'bob' }, level: 'manage' },
    { subject: { kind: 'company' }, level: 'edit' },
  ])
  return { drive, access, file }
}

const ON = { on: true, shown: ['ada', 'cy'] }
const OFF = { on: false }

describe('privacy mode on', () => {
  it('share targets: hidden people left out, no address, a nameless person "Unnamed person"; co-workers and the viewer stay', async () => {
    const { drive } = await setup(ON)
    expect(await drive.shareTargetsFor(cy)).toEqual({
      people: [
        { id: 'ada', name: 'Ada Owner', email: null },
        { id: 'cy', name: 'Unnamed person', email: null },
        { id: 'cw-1', name: 'Robo Helper', email: null },
      ],
      groups: [],
    })
    // Bob is never hidden from himself.
    expect((await drive.shareTargetsFor(bob)).people.map((p) => [p.id, p.name, p.email])).toContainEqual(['bob', 'Bob Hidden', null])
    // What Drive records (comment authors, mentions, access) still reads every member as they are.
    expect((await drive.shareTargets()).people.map((p) => p.email)).toEqual(['ada@test', 'bob@test', 'cy@test', 'cw-1@test'])
  })

  it('owner names, editor names and revision authors read "Hidden person" for others, the real name for the person themself', async () => {
    const { drive, file } = await setup(ON)
    expect((await drive.describeItems(ada, [file]))[`file:${file.id}`]!.ownerName).toBe('Hidden person')
    expect((await drive.describeItems(bob, [file]))[`file:${file.id}`]!.ownerName).toBe('Bob Hidden')

    await drive.acquireLock(bob, file.id, 'tab-bob')
    expect(await drive.lockStatus(ada, file.id)).toMatchObject({ state: 'locked', holder: { userId: 'bob', name: 'Hidden person' } })
    await expect(drive.writeText(ada, file.id, '# Mine')).rejects.toThrow('Hidden person is editing this file right now')

    expect(await drive.peopleNames(cy)).toEqual({ ada: 'Ada Owner', bob: 'Hidden person', cy: 'Unnamed person', 'cw-1': 'Robo Helper' })
    expect(await drive.hiddenPeople(ada)).toEqual(['bob'])
    expect(await drive.hiddenPeople(bob)).toEqual([])
  })

  it('the Archived view names who archived as "Hidden person"', async () => {
    const { drive, file } = await setup(ON)
    await drive.archive(bob, 'file', file.id)
    const groups = await drive.archived(ada)
    expect(groups.flatMap((g) => g.items).find((i) => i.id === file.id)).toMatchObject({ archivedBy: 'bob', archivedByName: 'Hidden person' })
  })
})

describe('privacy mode off', () => {
  it('every surface reads as before: everyone listed with their address, names (else address) on content', async () => {
    const { drive, file } = await setup(OFF)
    expect(await drive.shareTargetsFor(ada)).toEqual(await drive.shareTargets())
    expect((await drive.describeItems(ada, [file]))[`file:${file.id}`]!.ownerName).toBe('Bob Hidden')
    await drive.acquireLock(bob, file.id, 'tab-bob')
    expect(await drive.lockStatus(ada, file.id)).toMatchObject({ state: 'locked', holder: { name: 'Bob Hidden' } })
    // A nameless member reads by address, as before.
    expect(await drive.peopleNames(ada)).toEqual({ ada: 'Ada Owner', bob: 'Bob Hidden', cy: 'cy@test', 'cw-1': 'Robo Helper' })
    expect(await drive.hiddenPeople(ada)).toEqual([])
    await drive.archive(bob, 'file', file.id)
    expect((await drive.archived(ada)).flatMap((g) => g.items)[0]).toMatchObject({ archivedByName: 'Bob Hidden' })
  })
})

describe('sheet comments as listed (drive.sheet_comment_list)', () => {
  const people = [
    { id: 'ada', kind: 'human' as const },
    { id: 'bob', kind: 'human' as const },
  ]
  const comments = [
    {
      id: 'c1',
      author: 'Bob Hidden',
      author_id: 'bob',
      at: '2026-12-01T09:00:00.000Z',
      text: 'Ask @Ada Owner and @Bob Hidden.',
      mentions: [
        { name: 'Ada Owner', member_id: 'ada', start: 4, length: 10 },
        { name: 'Bob Hidden', member_id: 'bob', start: 19, length: 11 },
      ],
    },
    { id: 'c2', author: 'Excel User', author_id: null, at: '2026-12-01T10:00:00.000Z', text: 'Fine', mentions: [] },
  ]

  it('on: a hidden member as author or mention reads "Hidden person", the spans follow the text', () => {
    const [first, second] = maskComments(comments, memoryPrivacyView(ON, people, 'ada'))
    expect(first).toMatchObject({
      author: 'Hidden person',
      author_id: 'bob',
      text: 'Ask @Ada Owner and @Hidden person.',
      mentions: [
        { name: 'Ada Owner', member_id: 'ada', start: 4, length: 10 },
        { name: 'Hidden person', member_id: 'bob', start: 19, length: 14 },
      ],
    })
    const m = first!.mentions[1]!
    expect(first!.text.slice(m.start, m.start + m.length)).toBe('@Hidden person')
    expect(second).toEqual(comments[1])
  })

  it('off (or the hidden person themself): the comments as the workbook records them', () => {
    expect(maskComments(comments, memoryPrivacyView(OFF, people, 'ada'))).toEqual(comments)
    expect(maskComments(comments, memoryPrivacyView(ON, people, 'bob'))).toEqual(comments)
  })
})
