import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { driveJson, driveService, requestActor } from '../../../../seam'

/** As many suggestions as fit under the search field. */
const SUGGESTIONS = 8

/** GET ?q=<typed>: the best matches by name while a person types (drive.search is the same for the CLI and the agent). */
export const GET: RequestHandler = (event) =>
  driveJson(event, async () => {
    const actor = requestActor(event)
    const q = (event.url.searchParams.get('q') ?? '').slice(0, 255)
    return { items: await (await driveService()).searchNames(actor, q, SUGGESTIONS) }
  })
