import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bindTestPageActions, bindTestPageHost, diskBlobStore } from 'eigen-sdk/official/test-kernel'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryEditLockStore } from '../../../../../../locks'
import { memoryDriveAccess } from '../../../../../../memory-access'
import { createDriveService, type DriveService } from '../../../../../../service'
import { memoryDriveStore } from '../../../../../../store'
// Error reports and refusals are the page host's (seam.ts): the test kernel's stand-ins.
bindTestPageHost()
bindTestPageActions()

const { holder } = vi.hoisted(() => ({ holder: { drive: null as unknown } }))
vi.mock('../../../../../../seam', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../../../seam')>()),
  driveService: async () => holder.drive,
}))

const { DELETE } = await import('./+server')

const alice = { kind: 'user' as const, userId: 'alice' }
let dir: string
let drive: DriveService
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'drive-item-route-'))
  drive = createDriveService({
    store: memoryDriveStore(),
    blobs: diskBlobStore(dir, Buffer.alloc(32, 7)),
    access: memoryDriveAccess({ users: { alice: { role: 'member' } } }),
    maxUploadBytes: 1024,
    locks: memoryEditLockStore(),
  })
  holder.drive = drive
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const del = (id: string, query = '') => {
  const url = new URL(`http://localhost/api/drive/items/file/${id}${query}`)
  return DELETE({ locals: { user: { id: 'alice' } }, params: { type: 'file', id }, url, request: new Request(url, { method: 'DELETE' }) } as never)
}
const upload = () => drive.upload(alice, null, { name: 'a.txt', bytes: new TextEncoder().encode('keep me'), mime: 'text/plain' }, 'fail')
const content = async (id: string) => new TextDecoder().decode((await drive.readFile(alice, id)).bytes)

describe('DELETE /api/drive/items/[type]/[id]: the trash, never for good', () => {
  it('moves the item to the trash, from where it comes back whole', async () => {
    const file = await upload()
    expect((await del(file.id)).status).toBe(200)
    expect((await drive.trash(alice)).map((i) => i.id)).toEqual([file.id])
    await drive.restore(alice, 'file', file.id)
    expect(await content(file.id)).toBe('keep me')
  })

  it.each(['?forever=1', '?forever=0', '?forever'])('refuses %s: a live item is not trashed', async (query) => {
    const file = await upload()
    const res = await del(file.id, query)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'invalid', error: expect.stringContaining('never deletes for good') })
    expect(await drive.trash(alice)).toEqual([])
    expect(await content(file.id)).toBe('keep me')
  })

  it('refuses ?forever=1 on a trashed item, which survives with its content', async () => {
    const file = await upload()
    await drive.moveToTrash(alice, 'file', file.id)
    expect((await del(file.id, '?forever=1')).status).toBe(400)
    await drive.restore(alice, 'file', file.id)
    expect(await content(file.id)).toBe('keep me')
  })
})
