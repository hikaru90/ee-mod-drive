// Unit specs run outside the core's module host: every reader (request, tool caller, person, company)
// reads English unless a spec binds otherwise (bindTestReaderLocale, eigen-sdk/official/test-kernel).
import { beforeEach } from 'vitest'
import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'

beforeEach(() => bindTestReaderLocale('en'))
