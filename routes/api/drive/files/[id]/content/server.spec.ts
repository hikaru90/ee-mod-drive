import { bindTestPageActions, bindTestPageHost } from 'eigen-sdk/official/test-kernel'
import { describe, expect, it, vi } from 'vitest'
// Error reports and refusals are the page host's (seam.ts): the test kernel's stand-ins.
bindTestPageHost()
bindTestPageActions()

const { holder } = vi.hoisted(() => ({ holder: { drive: null as unknown } }))
vi.mock('../../../../../../seam', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../seam')>()
  // A 50 ms body idle deadline instead of 30 s, so the stall case runs fast.
  return { ...actual, driveService: async () => holder.drive, REQUEST_BODY_IDLE_TIMEOUT_MS: 50 }
})

const { GET, PUT } = await import('./+server')

describe('GET /api/drive/files/[id]/content', () => {
  it('downloads source bytes with their explicit binary MIME type', async () => {
    const bytes = Uint8Array.of(0, 255, 1, 2, 3)
    holder.drive = {
      readFile: vi.fn(async () => ({
        file: { id: 'png-1', name: 'pixel.png', mime: 'image/png' },
        bytes,
      })),
    }
    const response = await GET({
      locals: { user: { id: 'alice' } },
      params: { id: 'png-1' },
      url: new URL('http://localhost/api/drive/files/png-1/content?download=1'),
    } as never)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''pixel.png")
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
  })

  const revisionGet = (name: string, mime: string, query: string) => {
    holder.drive = {
      readRevisionBytes: vi.fn(async () => ({
        file: { id: 'f-1', name, mime },
        revision: { id: 'r-1', createdAt: new Date('2026-11-20T14:05:00Z') },
        bytes: Uint8Array.of(1, 2, 3),
      })),
    }
    return GET({
      locals: { user: { id: 'alice' } },
      params: { id: 'f-1' },
      url: new URL(`http://localhost/api/drive/files/f-1/content?revision=r-1${query}`),
    } as never)
  }

  it('an earlier version downloads by default, named after its time', async () => {
    const res = await revisionGet('logo.png', 'image/png', '')
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename*=UTF-8''${encodeURIComponent('logo (version 2026-11-20 14-05).png')}`,
    )
  })

  it('an image or PDF version shows inline with &inline=1 (comparing versions); SVG stays sandboxed', async () => {
    const png = await revisionGet('logo.png', 'image/png', '&inline=1')
    expect(png.headers.get('content-type')).toBe('image/png')
    expect(png.headers.get('content-disposition')).toMatch(/^inline;/)
    const svg = await revisionGet('logo.svg', 'image/svg+xml', '&inline=1')
    expect(svg.headers.get('content-type')).toBe('image/svg+xml')
    expect(svg.headers.get('content-security-policy')).toMatch(/^sandbox;/)
    const pdf = await revisionGet('plan.pdf', 'application/pdf', '&inline=1')
    expect(pdf.headers.get('content-disposition')).toMatch(/^inline;/)
    expect(pdf.headers.get('content-security-policy')).toBeNull()
  })

  it('other versions ignore &inline=1 and still download', async () => {
    const res = await revisionGet('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '&inline=1')
    expect(res.headers.get('content-disposition')).toMatch(/^attachment;/)
  })
})

describe('PUT /api/drive/files/[id]/content: refused early when too large', () => {
  const put = (body: BodyInit, headers: Record<string, string>) =>
    PUT({
      locals: { user: { id: 'alice' } },
      params: { id: 'f-1' },
      url: new URL('http://localhost/api/drive/files/f-1/content'),
      request: new Request('http://localhost/api/drive/files/f-1/content', { method: 'PUT', body, headers, duplex: 'half' } as RequestInit),
    } as never)

  it('a Content-Length over the limit is 413 before the body is read', async () => {
    const writeBytes = vi.fn()
    holder.drive = { writeBytes, maxUploadBytes: 100 }
    let read = false
    const body = new ReadableStream<Uint8Array>({ pull() { read = true } }, { highWaterMark: 0 })
    const res = await put(body, { 'content-length': '5000' })
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ code: 'too_large' })
    expect(read).toBe(false)
    expect(writeBytes).not.toHaveBeenCalled()
  })

  it('the bytes within the limit reach the service as they came', async () => {
    const writeBytes = vi.fn(async () => ({ ok: true }))
    holder.drive = { writeBytes, maxUploadBytes: 100 }
    const res = await put(Uint8Array.of(1, 2, 3), { 'content-length': '3' })
    expect(res.status).toBe(200)
    expect([...(writeBytes.mock.calls[0] as unknown as [unknown, unknown, Uint8Array])[2]]).toEqual([1, 2, 3])
  })

  it('a body that stops sending is aborted with 408 and the plain sentence (incident 2026-12-03)', async () => {
    const writeBytes = vi.fn()
    holder.drive = { writeBytes, maxUploadBytes: 100 }
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(Uint8Array.of(1, 2))
      },
    })
    const res = await put(body, {})
    expect(res.status).toBe(408)
    expect(await res.json()).toMatchObject({ code: 'body_stalled' })
    expect(writeBytes).not.toHaveBeenCalled()
  })
})
