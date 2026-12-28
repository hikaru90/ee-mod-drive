/**
 * Finding files and folders by name while a person types, typos included (drive.search and the
 * suggestions under Drive's search field, wish fe4a12b1). Plain string matching over names, in
 * memory: pg_trgm is not among the core's extensions and a module's role may not create one.
 *
 * Best first: the name itself, then names that start with what was typed, names with a word that
 * does, names that contain it, and last the similar ones (a letter wrong, missing, extra or two
 * swapped), fewest typos first.
 */

export const NAME_MATCHES = ['exact', 'prefix', 'word', 'contains', 'similar'] as const
export type NameMatch = (typeof NAME_MATCHES)[number]

/** What the ranking reads of an item; `copied`: a source's read-only copy (e.g. GitHub), after people's own at equal rank. */
export type NamedItem = { type: 'folder' | 'file'; id: string; name: string; copied: boolean }
export type RankedName<T extends NamedItem = NamedItem> = { item: T; match: NameMatch; typos: number }

const SEPARATORS = /[^\p{L}\p{N}]+/u
/** A typo that starts inside a word ("Vorlgae" in "Rechnungsvorlage") counts a little more than one at a word's start. */
const MID_WORD = 0.5

/**
 * A name as it is compared: lower case, without accents, and ä/ae, ö/oe, ü/ue, ß/ss the same
 * ("Kueche", "Kuche" and "Küche" find each other). A prefix stays a prefix.
 */
export function foldName(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/([aou])e/g, '$1')
}

/** How many typos a word of this length may hold; a number has none (2025 is not a typo of 2026). */
function typosAllowed(word: string): number {
  if (/\p{N}/u.test(word) || word.length < 4) return 0
  if (word.length < 7) return 1
  return word.length < 12 ? 2 : 3
}

/**
 * The fewest typos with which `word` occurs somewhere in `name` (wrong, missing, extra letter or two
 * neighbours swapped), at most `max`; null when it takes more. The end is free, so a word still being
 * typed already matches.
 */
function typosWithin(word: string, name: string, max: number): number | null {
  const n = word.length
  let before = new Float64Array(n + 1)
  let last = new Float64Array(n + 1)
  let row = new Float64Array(n + 1)
  for (let i = 0; i <= n; i++) last[i] = i
  let best = last[n]!
  for (let j = 1; j <= name.length; j++) {
    const c = name.charCodeAt(j - 1)
    row[0] = j < name.length && SEPARATORS.test(name[j - 1]!) ? 0 : MID_WORD
    for (let i = 1; i <= n; i++) {
      let v = last[i - 1]! + (word.charCodeAt(i - 1) === c ? 0 : 1)
      if (last[i]! + 1 < v) v = last[i]! + 1
      if (row[i - 1]! + 1 < v) v = row[i - 1]! + 1
      if (i > 1 && j > 1 && word.charCodeAt(i - 1) === name.charCodeAt(j - 2) && word.charCodeAt(i - 2) === c && before[i - 2]! + 1 < v)
        v = before[i - 2]! + 1
      row[i] = v
    }
    if (row[n]! < best) best = row[n]!
    ;[before, last, row] = [last, row, before]
  }
  return best < max + 1 ? best : null
}

function matchOf(query: string, words: readonly string[], raw: string, isFile: boolean): { match: NameMatch; typos: number } | null {
  const name = foldName(raw)
  const dot = isFile ? name.lastIndexOf('.') : -1
  if (name === query || (dot > 0 && name.slice(0, dot) === query)) return { match: 'exact', typos: 0 }
  if (name.startsWith(query)) return { match: 'prefix', typos: 0 }
  if (words.length === 0) return name.includes(query) ? { match: 'contains', typos: 0 } : null
  const nameWords = name.split(SEPARATORS)
  if (words.every((w) => nameWords.some((n) => n.startsWith(w)))) return { match: 'word', typos: 0 }
  if (name.includes(query) || words.every((w) => name.includes(w))) return { match: 'contains', typos: 0 }
  let typos = 0
  for (const w of words) {
    if (name.includes(w)) continue
    const allowed = typosAllowed(w)
    const found = allowed === 0 ? null : typosWithin(w, name, allowed)
    if (found === null) return null
    typos += found
  }
  return { match: 'similar', typos }
}

/** Every item whose name matches what was typed, best first. */
export function rankNames<T extends NamedItem>(typed: string, items: Iterable<T>): RankedName<T>[] {
  const query = foldName(typed.trim())
  if (!query) return []
  const words = query.split(SEPARATORS).filter(Boolean)
  const out: RankedName<T>[] = []
  for (const item of items) {
    const found = matchOf(query, words, item.name, item.type === 'file')
    if (found) out.push({ item, ...found })
  }
  return out.sort(
    (a, b) =>
      NAME_MATCHES.indexOf(a.match) - NAME_MATCHES.indexOf(b.match) ||
      a.typos - b.typos ||
      Number(a.item.copied) - Number(b.item.copied) ||
      a.item.name.length - b.item.name.length ||
      (a.item.name < b.item.name ? -1 : a.item.name > b.item.name ? 1 : 0),
  )
}
