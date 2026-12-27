import { expect, test } from 'vitest'
import { countdown } from './message'
test('Countdown', () => { expect(countdown(900)).toBe('15:00'); expect(countdown(65)).toBe('1:05'); expect(countdown(9)).toBe('0:09') })
