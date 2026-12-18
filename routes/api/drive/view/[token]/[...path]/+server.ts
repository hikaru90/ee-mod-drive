import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { error } from '@sveltejs/kit'
import { DriveError, driveService, viewMimeFor } from '../../../../../../seam'
import { blobsOf, readerLocale } from 'eigen-sdk/official'
import { driveError, localizeDriveError } from '../../../../../../service'
import { srv } from '../../../../../../server-messages'
import { driveContext } from '../../../../../../context'

/**
 * GET a rendered HTML page or one of its files: /api/drive/view/<token>/<path>,
 * the path below the folder the HTML file sits in (a top-level file loads
 * only itself). Read as the person the token names, with Drive's own
 * access check; served sandboxed (the host's view headers).
 */
export const GET: RequestHandler = async (event) => {
  const scope = blobsOf(driveContext()).viewTokens.read(event.params.token, Date.now())
  const locale = await readerLocale(event)
  if (!scope) error(403, srv('srv_view_link_expired', locale))
  if (event.locals.user?.id !== scope.userId) error(403, srv('srv_view_link_other', locale))
  const actor = { kind: 'user', userId: scope.userId } as const
  const segments = event.params.path.split('/')
  const drive = await driveService()
  try {
    // The page itself by its id (works when the folder isn't shared with the reader); its files by path.
    const own = segments.length === 1 && segments[0] === scope.fileName
    if (!own && scope.folderId === null) throw driveError('not_found', 'srv_page_top_only_itself')
    const out = own ? await drive.readFile(actor, scope.fileId) : await drive.readAtPath(actor, scope.folderId!, segments)
    return new Response(out.bytes.slice().buffer as ArrayBuffer, {
      headers: {
        ...blobsOf(driveContext()).viewTokens.headers(event.url.origin, event.params.token),
        'content-type': viewMimeFor(out.file.name),
        'content-length': String(out.bytes.byteLength),
      },
    })
  } catch (err) {
    if (err instanceof DriveError) error(err.code === 'forbidden' ? 403 : err.code === 'not_found' ? 404 : 400, localizeDriveError(err, locale).message)
    throw err
  }
}
