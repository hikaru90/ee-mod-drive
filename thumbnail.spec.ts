import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { THUMBNAIL_EDGE, thumbnailOf } from './thumbnail'

describe('drive: small pictures for lists and cards (wish 76e3fc84)', () => {
  it('a photo becomes a small upright WebP', async () => {
    const photo = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#a3d8f4' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer()
    const meta = await sharp(await thumbnailOf(photo, 'foto.jpg')).metadata()
    expect(meta).toMatchObject({ format: 'webp', width: THUMBNAIL_EDGE / 2, height: THUMBNAIL_EDGE })
  })

  it('a small image is not blown up; what is no image is refused in a sentence', async () => {
    const icon = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#000' } }).png().toBuffer()
    expect(await sharp(await thumbnailOf(icon, 'i.png')).metadata()).toMatchObject({ width: 16, height: 16 })
    await expect(thumbnailOf(new TextEncoder().encode('no image'), 'x.png')).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('x.png') })
  })
})
