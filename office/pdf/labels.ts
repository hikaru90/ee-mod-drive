import type { AnnotationKind, ReviewState } from 'eigen-sdk/official/office/pdf/annotate-model'
import { m } from '../../m'

/** An annotation kind's name in the page's UI language (the SDK's kindLabel is English, for tool errors). */
export function pdfKindLabel(kind: AnnotationKind | 'Other'): string {
  const labels: Record<AnnotationKind | 'Other', () => string> = {
    Highlight: m.drive_pdf_kind_highlight,
    Underline: m.drive_pdf_kind_underline,
    StrikeOut: m.drive_pdf_kind_strikeout,
    Squiggly: m.drive_pdf_kind_squiggly,
    Text: m.drive_sheet_note_label,
    Ink: m.drive_pdf_kind_ink,
    FreeText: m.drive_sheet_insert_textbox,
    Square: m.drive_sheet_shape_rect,
    Circle: m.drive_pdf_kind_circle,
    Line: m.drive_sheet_shape_line,
    Other: m.drive_pdf_kind_other,
  }
  return labels[kind]()
}

/** A Review state (ISO 32000-2 §12.5.6.3) in the page's UI language. */
export function pdfReviewState(state: ReviewState): string {
  const labels: Record<ReviewState, () => string> = {
    None: m.drive_pdf_review_none,
    Accepted: m.drive_pdf_review_accepted,
    Rejected: m.drive_pdf_review_rejected,
    Cancelled: m.drive_pdf_review_cancelled,
    Completed: m.drive_pdf_review_completed,
  }
  return labels[state]()
}

/** The drawing surface's label for a tool: "Draw a note on page 3". */
export function pdfDrawLabel(kind: AnnotationKind, page: number): string {
  const labels: Record<AnnotationKind, (p: { page: number }) => string> = {
    Highlight: m.drive_pdf_draw_highlight,
    Underline: m.drive_pdf_draw_underline,
    StrikeOut: m.drive_pdf_draw_strikeout,
    Squiggly: m.drive_pdf_draw_squiggly,
    Text: m.drive_pdf_draw_text,
    Ink: m.drive_pdf_draw_ink,
    FreeText: m.drive_pdf_draw_freetext,
    Square: m.drive_pdf_draw_square,
    Circle: m.drive_pdf_draw_circle,
    Line: m.drive_pdf_draw_line,
  }
  return labels[kind]({ page })
}

/** Stands in for a person's name in a message, so the name can be set in bold between the parts. */
export const NAME_SLOT = '\u0000'
/** A message rendered with `{ name: NAME_SLOT }`, split around the name: [before, after]. */
export function aroundName(message: string): [string, string] {
  const at = message.indexOf(NAME_SLOT)
  return [message.slice(0, at), message.slice(at + NAME_SLOT.length)]
}
