import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { pageActions } from 'eigen-sdk/official'
import { z } from 'zod'
import {
  DriveError,
  driveJson,
  driveService,
  itemType,
  parseBody,
  requestActor,
} from '../../../../../../seam'

const patch = z.union([
  z.object({ name: z.string() }).strict(),
  z.object({ folderId: z.string().min(1).nullable() }).strict(),
])

/** PATCH { name } renames, { folderId } moves. DELETE moves to the trash; ?forever=1 deletes a trashed item for good. */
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
    const forever = event.url.searchParams.get('forever')
    if (forever !== null && forever !== '1')
      throw new DriveError('invalid', 'forever must be 1 when given.')
    // Delete forever runs the registry tool as the person, so each permanent delete is a logged
    // tool.executed kernel event (GoBD), not a direct service call.
    if (forever === '1') await pageActions().runAsPerson(actor.userId, 'drive.delete_forever', { type, id: event.params.id })
    else await (await driveService()).moveToTrash(actor, type, event.params.id)
    return { ok: true }
  })
