import type { PageServerLoad } from 'eigen-sdk/official/ui/types'
import { DRIVE_LISTING } from '../../../../invalidation'
import { driveService, drivePage, requestActor } from '../../../../seam'

/** A folder: its contents, the path to it, and what you may do there (access-checked; no view → 404). */
export const load = (async (event) => {
  event.depends(DRIVE_LISTING)
  const actor = requestActor(event)
  const drive = await driveService()
  const q = event.url.searchParams.get('q')?.trim() ?? ''
  return drivePage(event, async () => {
    // The listing and a search don't depend on each other: one round trip, not two.
    const [listing, found] = await Promise.all([drive.listFolder(actor, event.params.id), q ? drive.searchOrSimilar(actor, q) : null])
    const results = found?.items ?? null
    return {
      listing,
      root: listing.root,
      query: q,
      results,
      similar: found?.similar ?? false,
      describe: await drive.describeItems(actor, results ?? listing.items),
    }
  })
}) satisfies PageServerLoad
