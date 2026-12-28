import { describe, expect, it } from 'vitest'
import { foldName, rankNames, type NamedItem } from './name-search'

const item = (name: string, over: Partial<NamedItem> = {}): NamedItem => ({ type: 'file', id: name, name, copied: false, ...over })
const found = (typed: string, names: string[]) => rankNames(typed, names.map((n) => item(n))).map((r) => r.item.name)

describe('drive: finding names while typing (wish fe4a12b1)', () => {
  it.each([
    ['Rechnugn', 'Rechnung 2026-114.pdf'],
    ['Vertag', 'Mietvertrag.docx'],
    ['Vertag', 'Vertrag Weber.docx'],
    ['Anebgot', 'Angebot Küche.pdf'],
    ['Vorlgae', 'Rechnungsvorlage.docx'],
    ['Webr Rechnugn', 'Rechnung Weber.pdf'],
  ])('%s finds %s', (typed, name) => {
    expect(found(typed, ['Urlaub.jpg', name, 'Protokoll.md'])).toEqual([name])
  })

  it('umlauts and case do not matter, however they are typed', () => {
    for (const typed of ['küche', 'KÜCHE', 'kueche', 'kuche', 'ku\u0308che', 'kue']) expect(found(typed, ['Küche.png', 'Bad.png'])).toEqual(['Küche.png'])
    expect(found('strasse', ['Straße.md'])).toEqual(['Straße.md'])
  })

  it('what is typed letter by letter keeps finding the name (a prefix folds to a prefix)', () => {
    for (const name of ['Neue Steuererklärung.pdf', 'Aerztekammer.md', 'Größe.csv'])
      for (let n = 1; n <= name.length; n++) expect(foldName(name).startsWith(foldName(name.slice(0, n)))).toBe(true)
  })

  it('exact, then prefix, then a later word, then inside a word, then similar', () => {
    const names = ['Vertrog.md', 'Mietvertrag.md', 'Der Vertrag.md', 'Vertragsentwurf.md', 'Vertrag.md']
    expect(rankNames('vertrag', names.map((n) => item(n))).map((r) => [r.item.name, r.match])).toEqual([
      ['Vertrag.md', 'exact'],
      ['Vertragsentwurf.md', 'prefix'],
      ['Der Vertrag.md', 'word'],
      ['Mietvertrag.md', 'contains'],
      ['Vertrog.md', 'similar'],
    ])
  })

  it('at equal rank people’s own files come before a source’s copies', () => {
    const rows = [item('README.md', { id: 'git', copied: true }), item('README.md', { id: 'own' })]
    expect(rankNames('readme', rows).map((r) => r.item.id)).toEqual(['own', 'git'])
  })

  it('short words and numbers must be right: no guesses', () => {
    expect(found('2025', ['Bilanz 2026.xlsx'])).toEqual([])
    expect(found('abc', ['abd.md'])).toEqual([])
    expect(found('  ', ['a.md'])).toEqual([])
  })

  it('ranks 20,000 names between two keystrokes', () => {
    const words = ['Rechnung', 'Vertrag', 'Angebot', 'Protokoll', 'Baustelle', 'Kalkulation', 'Entwurf', 'Küche']
    const rows = Array.from({ length: 20_000 }, (_, i) => item(`${words[i % 8]} ${words[(i >> 3) % 8]} ${i}.pdf`))
    rankNames('Rechnugn', rows)
    const start = performance.now()
    const out = rankNames('Rechnugn', rows)
    const ms = performance.now() - start
    expect(out[0]!.item.name).toContain('Rechnung')
    // Far above what it takes, so a busy machine does not fail it.
    expect(ms).toBeLessThan(1500)
  })
})
