import FileIcon from '@lucide/svelte/icons/file'
import FileTextIcon from '@lucide/svelte/icons/file-text'
import FolderIcon from '@lucide/svelte/icons/folder'
import ImageIcon from '@lucide/svelte/icons/image'
import PresentationIcon from '@lucide/svelte/icons/presentation'
import SheetIcon from '@lucide/svelte/icons/sheet'
import type { DriveItemKind } from './display'

/** The one icon per kind of item: in the listing and in the search field's suggestions. */
export const ITEM_ICONS: Record<DriveItemKind, typeof FileIcon> = {
  folder: FolderIcon,
  document: FileTextIcon,
  table: SheetIcon,
  image: ImageIcon,
  pdf: FileTextIcon,
  word: FileTextIcon,
  slides: PresentationIcon,
  sheet: SheetIcon,
  file: FileIcon,
}
