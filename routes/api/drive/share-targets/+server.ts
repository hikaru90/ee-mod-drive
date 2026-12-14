import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { driveJson, driveService, requestActor } from '../../../../seam'

/** People and groups the Share dialog can name (signed-in members only), as privacy mode shows them to this person. */
export const GET: RequestHandler = (event) =>
  driveJson(event, async () => (await driveService()).shareTargetsFor(requestActor(event)))
