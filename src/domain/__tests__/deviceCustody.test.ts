import { describe, expect, it } from 'vitest'
import { isOutstanding, isReturnRequested } from '../deviceCustody'
import type { CustodySummary, RecordedCustodyStatus } from '../deviceCustody'

const summary = (status: RecordedCustodyStatus): CustodySummary => ({ id: 1, status, holder: 'Casey Rivera' })

describe('custody counts', () => {
  it('counts a requested return as due back and as still out with the holder', () => {
    expect(isReturnRequested(summary('return_requested'))).toBe(true)
    expect(isOutstanding(summary('return_requested'))).toBe(true)
  })

  it('does not count an issued device without a request as due back', () => {
    expect(isReturnRequested(summary('issued'))).toBe(false)
    expect(isOutstanding(summary('issued'))).toBe(true)
  })

  it('counts neither a returned device nor one without a recorded handoff', () => {
    for (const custody of [summary('returned'), undefined]) {
      expect(isReturnRequested(custody)).toBe(false)
      expect(isOutstanding(custody)).toBe(false)
    }
  })
})
