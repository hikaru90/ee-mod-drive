import sharp from 'sharp'
import { driveError } from './service'

/**
 * A small picture of an image file for Drive's lists and cards (wish 76e3fc84): a phone decoding
 * full-size photos for 28px tiles stutters while it scrolls. Turned upright as the camera recorded
 * it; an animated image shows its first frame.
 */

/** The longest edge: a grid card on a sharp screen. */
export const THUMBNAIL_EDGE = 480

/** The image as a small WebP; bytes that are no readable image are refused in a sentence. */
export async function thumbnailOf(bytes: Uint8Array, name: string): Promise<Uint8Array> {
  try {
    return await sharp(bytes, { failOn: 'none' })
      .rotate()
      .resize({ width: THUMBNAIL_EDGE, height: THUMBNAIL_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer()
  } catch (err) {
    throw Object.assign(driveError('invalid', 'srv_no_thumbnail', { name }), { cause: err })
  }
}
