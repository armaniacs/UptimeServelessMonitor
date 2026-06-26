import { describe, it, expect } from 'vitest'
import { computeOverallStatus } from '@/shared/status-logic'

describe('computeOverallStatus', () => {
  const monitors = [{ id: 1 }, { id: 2 }, { id: 3 }]

  it('全UP → operational', () => {
    const hbs = new Map([[1, { status: 1 as const }], [2, { status: 1 as const }], [3, { status: 1 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('operational')
  })

  it('一部DOWN → partial_outage', () => {
    const hbs = new Map([[1, { status: 1 as const }], [2, { status: 0 as const }], [3, { status: 1 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('partial_outage')
  })

  it('全DOWN → major_outage', () => {
    const hbs = new Map([[1, { status: 0 as const }], [2, { status: 0 as const }], [3, { status: 0 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('major_outage')
  })

  it('モニターなし → operational', () => {
    expect(computeOverallStatus([], new Map())).toBe('operational')
  })

  it('heartbeat がないモニターは UP とみなす', () => {
    const hbs = new Map([[2, { status: 0 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('partial_outage')
  })
})
