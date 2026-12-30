import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { betWithin, dealSteps, makeReporter, money, moneyFeedback, parseReport } from './game.js'

test('parses a hidden dealer card and visible totals', () => {
  assert.deepEqual(parseReport('playing|15|7|10C,5H|7D,?|Hit or stand?'), {
    phase: 'playing', playerTotal: '15', dealerTotal: '7',
    player: ['10C', '5H'], dealer: ['7D', '?'], message: 'Hit or stand?',
  })
})

test('rejects an invalid report', () => {
  assert.throws(() => parseReport('wrong'), /Invalid Blood report/)
  assert.throws(() => parseReport('other|15|7|10C|7D|bad'), /Unknown Blood phase/)
  assert.throws(() => parseReport('playing|bad|7|10C|7D|bad'), /Invalid Blood totals/)
})

test('formats and bounds wagers, including an all-in remainder', () => {
  assert.equal(money(5000), '$50.00')
  assert.equal(money(5750), '$57.50')
  assert.equal(betWithin(5000, 500), 500)
  assert.equal(betWithin(5250, 5500), 5250)
  assert.equal(betWithin(5250, 4750), 4500)
  assert.equal(betWithin(250, 500), 250)
  assert.equal(betWithin(0, 500), 0)
  assert.equal(parseReport('playing|15|7|10C,5H|7D,?|Hit or stand?|4500|500').balance, 4500)
})

test('money feedback distinguishes wagers, payouts, and losses', () => {
  assert.equal(moneyFeedback('playing', 4500, 5000, 500), null)
  assert.deepEqual(moneyFeedback('dealer', 4500, 5000, 500), {
    kind: 'out', title: 'Bet lost', detail: '−$5.00 · no payout', movement: 0,
  })
  assert.deepEqual(moneyFeedback('push', 5000, 5000, 500), {
    kind: 'neutral', title: 'Bet returned', detail: '+$5.00 · no gain or loss', movement: 500,
  })
  assert.deepEqual(moneyFeedback('player', 5500, 5000, 500), {
    kind: 'in', title: 'Winnings added', detail: '+$10.00 returned · +$5.00 net', movement: 1000,
  })
  assert.deepEqual(moneyFeedback('blackjack', 5750, 5000, 500), {
    kind: 'in', title: 'Blackjack payout!', detail: '+$12.50 returned · +$7.50 net', movement: 1250,
  })
})

test('dealing alternates hands and reveals only the first dealer card', () => {
  assert.deepEqual(dealSteps(['10C', '5H'], ['7D', '?']), [
    { id: 'player-cards', cards: ['10C'] },
    { id: 'dealer-cards', cards: ['7D'] },
    { id: 'player-cards', cards: ['10C', '5H'] },
    { id: 'dealer-cards', cards: ['7D', '?'] },
  ])
})

test('Blood Wasm starts, replays hits and stands, and resets with a new seed', async () => {
  const bytes = await readFile(new URL('./blackjack.wasm', import.meta.url))
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const exports = instance.exports
  if (typeof exports.__wasm_call_ctors === 'function') exports.__wasm_call_ctors()
  const report = makeReporter(exports)
  const seed = 42n
  const start = report(seed, [])
  assert.equal(start.player.length, 2)
  assert.equal(start.dealer.length, 2)
  assert.deepEqual(start, report(seed, []))
  assert.equal(start.dealer[1], '?')
  const hit = report(seed, [1])
  assert.equal(hit.player.length, 3)
  assert.deepEqual(hit.player.slice(0, 2), start.player)
  assert.deepEqual(hit.dealer.slice(0, 1), start.dealer.slice(0, 1))
  const stood = report(seed, [1, 2])
  assert.notEqual(stood.phase, 'playing')
  assert.notEqual(stood.dealer[1], '?')
  assert.notEqual(report(99n, []).player.join(','), start.player.join(','))
  assert.deepEqual(report(seed, []), start)
  const largeSeed = 0xf123456789abcdefn
  const largeStart = report(largeSeed, [])
  assert.deepEqual(report(largeSeed, [1]).player.slice(0, 2), largeStart.player)
  assert.deepEqual(report(largeSeed, []), largeStart)
})

test('Blood Wasm validates wagers and carries bankroll through an action', async () => {
  const bytes = await readFile(new URL('./blackjack.wasm', import.meta.url))
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const exports = instance.exports
  if (typeof exports.__wasm_call_ctors === 'function') exports.__wasm_call_ctors()
  const report = makeReporter(exports)
  const start = report(42n, [], 5000, 500)
  assert.equal(start.balance, 4500)
  assert.equal(start.bet, 500)
  assert.deepEqual(report(42n, [1], 5000, 500).player.slice(0, 2), start.player)
  assert.equal(report(42n, [], 5000, 600).phase, 'error')
  assert.equal(report(42n, [], 250, 250).balance, 0)
})
