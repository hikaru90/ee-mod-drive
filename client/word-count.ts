/**
 * Words and characters of a document's text, for the quiet count under the
 * editor. A word is a whitespace-separated token holding at least one letter
 * or digit, so Markdown markers ("#", "-", "**", "|") are not counted.
 * Characters are Unicode code points without line breaks.
 */
export function countText(text: string): { words: number; characters: number } {
  let words = 0
  for (const token of text.split(/\s+/u)) if (/[\p{L}\p{N}]/u.test(token)) words++
  return { words, characters: [...text.replace(/[\r\n]/g, '')].length }
}
