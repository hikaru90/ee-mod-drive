import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { pageActions } from 'eigen-sdk/official'
import { batchBody, driveJson, parseBody, requestActor } from '../../../../../seam'

/** POST { items }: the Trash selection's Delete forever (confirmed in the UI) — needs manage per item (drive.delete_forever_many). */
export const POST: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const b = await parseBody(event.request, batchBody)
    // Through the registry as the person: the permanent delete is a logged tool.executed kernel event (GoBD).
    return pageActions().runAsPerson(actor.userId, 'drive.delete_forever_many', { items: b.items })
  })
