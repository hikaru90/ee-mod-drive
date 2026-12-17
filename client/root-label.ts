import { m } from '../m'

/**
 * A path root's name in the page's UI language. The server names its fixed roots in English
 * (service.ts: My drive, Shared with me, Messages, and the overview's Overview — the agent tools
 * read them too); the route the root points at says which one it is. A source's root keeps the
 * source's own name.
 */
export function rootLabel(root: { label: string; href: string }): string {
  if (root.href === '/drive')
    return root.label === 'Overview' ? m.drive_page_title_overview() : m.drive_browser_my_drive()
  if (root.href === '/drive/shared') return m.drive_browser_shared_with_me()
  if (root.href === '/messages' || root.href.startsWith('/messages/')) return m.drive_browser_messages()
  return root.label
}
