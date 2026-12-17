import { describe, expect, it } from 'vitest'
import { countText } from './word-count'

describe('countText', () => {
  it('counts whitespace-separated words, not Markdown markers', () => {
    expect(countText('# Title\n\n- one **two**\n- [ ] three')).toEqual({ words: 4, characters: 31 })
  })
  it('is zero for an empty or blank document', () => {
    expect(countText('')).toEqual({ words: 0, characters: 0 })
    expect(countText('  \n ')).toEqual({ words: 0, characters: 3 })
  })
  it('counts non-Latin words and code points', () => {
    expect(countText('Grüße 世界 42')).toEqual({ words: 3, characters: 11 })
  })
})
