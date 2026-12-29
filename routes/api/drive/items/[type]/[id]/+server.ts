import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { z } from 'zod'
import {
  driveJson,
  driveService,
  itemType,
  parseBody,
  requestActor,
} from '../../../../../../seam'
import { driveError } from '../../../../../../service'

const patch = z.union([
  z.object({ name: z.string() }).strict(),
  z.object({ folderId: z.string().min(1).nullable() }).strict(),
])

/** PATCH { name } renames, { folderId } moves. DELETE moves to the trash; nothing deletes for good. */
export const PATCH: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const type = itemType(event.params.type)
    const b = await parseBody(event.request, patch)
    const drive = await driveService()
    return 'name' in b
      ? drive.rename(actor, type, event.params.id, b.name)
      : drive.move(actor, type, event.params.id, b.folderId)
  })

export const DELETE: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const type = itemType(event.params.type)
    // Drive only soft-deletes (owner, 2026-12-29). A leftover ?forever= is refused, never read as a plain trash.
    if (event.url.searchParams.has('forever')) throw driveError('invalid', 'srv_no_delete_forever')
    await (await driveService()).moveToTrash(actor, type, event.params.id)
    return { ok: true }
  })
