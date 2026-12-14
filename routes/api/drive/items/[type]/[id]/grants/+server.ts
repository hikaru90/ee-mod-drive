import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import {
  driveJson,
  driveService,
  grantsBody,
  itemType,
  parseBody,
  requestActor,
} from '../../../../../../../seam'

/**
 * The Share dialog: the item's direct grants (manage only) and replacing them. `names`: the people
 * the grants name as privacy mode shows them to this person (a hidden person reads "Hidden person";
 * the picker's share targets leave them out).
 */
export const GET: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const drive = await driveService()
    const grants = await drive.getGrants(actor, itemType(event.params.type), event.params.id)
    const all = await drive.peopleNames(actor)
    const names: Record<string, string> = {}
    for (const g of grants) if (g.subject.kind === 'user' && all[g.subject.userId] !== undefined) names[g.subject.userId] = all[g.subject.userId]!
    return { grants, names }
  })

export const PUT: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const type = itemType(event.params.type)
    const b = await parseBody(event.request, grantsBody)
    return {
      grants: await (await driveService()).setGrants(actor, type, event.params.id, b.grants),
    }
  })
