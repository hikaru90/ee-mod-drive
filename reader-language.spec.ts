import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { bindTestHost, bindTestReaderLocale, diskBlobStore } from 'eigen-sdk/official/test-kernel'
import { memoryEditLockStore } from './locks'
import { memoryDriveAccess } from './memory-access'
import { createDriveService } from './service'
import { memoryDriveStore } from './store'
import { createDriveTools } from './tools'

// Refusals are the host's (toolError): the test kernel binds its stand-in host.
bindTestHost()

const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'drive-lang-'))
  dirs.push(dir)
  const access = memoryDriveAccess({ users: { alice: { role: 'member' }, bob: { role: 'member' } } })
  const drive = createDriveService({ store: memoryDriveStore(), blobs: diskBlobStore(dir, Buffer.alloc(32, 7)), access, maxUploadBytes: 4 << 20, locks: memoryEditLockStore() })
  const tools = createDriveTools({ service: async () => drive })
  const tool = (n: string) => tools.find((t) => t.name === n)!
  const human = (id: string) => ({ principal: { id, kind: 'human' as const, roles: ['member'] }, requestId: 'r' })
  const agent = { principal: { id: 'agent:1', kind: 'agent' as const, roles: ['agent'] }, requestId: 'r' }
  return { drive, tool, human, agent }
}

describe('Drive refusals in the reader’s language (coreApi 1.12.0)', () => {
  it('a person reads a refusal in their own language; the agent in the company’s', async () => {
    bindTestReaderLocale('en', { people: { bob: 'de' }, company: 'de' })
    const { drive, tool, human, agent } = await setup()
    const folder = await drive.createFolder({ kind: 'user', userId: 'alice' }, null, 'Plans')
    await expect(tool('drive.list').handler(human('bob'), { folder_id: folder.id })).rejects.toMatchObject({
      code: 'not_found',
      message: 'Diesen Ordner gibt es nicht.',
    })
    await expect(tool('drive.list').handler(human('alice'), { folder_id: 'missing' })).rejects.toMatchObject({
      message: 'No such folder.',
    })
    await expect(tool('drive.list').handler(agent, { folder_id: 'missing' })).rejects.toMatchObject({
      message: 'Diesen Ordner gibt es nicht.',
    })
  })
})
