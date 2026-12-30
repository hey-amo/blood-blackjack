const suits = { C: '♣', D: '♦', H: '♥', S: '♠' }
const suitNames = { C: 'clubs', D: 'diamonds', H: 'hearts', S: 'spades' }
const ranks = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' }
export function parseReport(text) {
  const fields = text.split('|')
  if (fields.length !== 6 && fields.length !== 8) throw Error('Invalid Blood report')
  const [phase, playerTotal, dealerTotal, player, dealer, message] = fields
  if (!['playing', 'blackjack', 'player', 'dealer', 'push', 'error'].includes(phase)) {
    throw Error(`Unknown Blood phase: ${phase}`)
  }
  if (!/^\d+$/.test(playerTotal) || !/^\d+$/.test(dealerTotal)) {
    throw Error('Invalid Blood totals')
  }
  const cards = value => value ? value.split(',') : []
  const report = { phase, playerTotal, dealerTotal, player: cards(player), dealer: cards(dealer), message }
  if (fields.length === 8) {
    if (!/^\d+$/.test(fields[6]) || !/^\d+$/.test(fields[7])) throw Error('Invalid Blood money')
    report.balance = Number(fields[6])
    report.bet = Number(fields[7])
  }
  return report
}

function showCards(id, cards) {
  const target = document.getElementById(id)
  const previousCount = target.children.length
  while (target.children.length > cards.length) target.lastElementChild.remove()
  for (const [index, code] of cards.entries()) {
    let card = target.children[index]
    if (card?.dataset.code === code) continue
    const flip = card?.dataset.code === '?' && code !== '?'
    if (card) card.remove()
    card = document.createElement('div')
    card.className = 'card'
    card.dataset.code = code
    if (code === '?') {
      card.classList.add('hidden')
      card.textContent = '?'
      card.setAttribute('aria-label', 'Face-down card')
    } else {
      if (!/^(?:A|K|Q|J|10|[2-9])[CDHS]$/.test(code)) throw Error(`Invalid Blood card: ${code}`)
      const rank = code.slice(0, -1)
      const suit = code.slice(-1)
      if (suit === 'D' || suit === 'H') card.classList.add('red')
      const symbol = document.createElement('small')
      symbol.textContent = suits[suit]
      symbol.setAttribute('aria-hidden', 'true')
      card.append(rank, symbol)
      card.setAttribute('aria-label', `${ranks[rank] || rank} of ${suitNames[suit]}`)
    }
    target.insertBefore(card, target.children[index] || null)
    animateCard(card, flip, Math.max(0, index - previousCount) * 110)
  }
}

function animateCard(card, flip, delay) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (!card.animate) {
    card.classList.add(flip ? 'flip' : 'fallback-deal')
    return
  }
  if (flip) {
    card.animate([
      { transform: 'perspective(650px) rotateY(90deg)', opacity: .3 },
      { transform: 'perspective(650px) rotateY(-8deg)', opacity: 1, offset: .75 },
      { transform: 'perspective(650px) rotateY(0deg)', opacity: 1 },
    ], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' })
    return
  }
  const deck = document.getElementById('deck').getBoundingClientRect()
  const to = card.getBoundingClientRect()
  const dx = deck.left + deck.width / 2 - (to.left + to.width / 2)
  const dy = deck.top + deck.height / 2 - (to.top + to.height / 2)
  card.animate([
    { transform: `translate(${dx}px, ${dy}px) rotate(-17deg) scale(.82)`, opacity: 0 },
    { transform: `translate(${dx * .72}px, ${dy * .72}px) rotate(-10deg) scale(.9)`, opacity: 1, offset: .22 },
    { transform: 'translate(0, -5px) rotate(2deg) scale(1.03)', opacity: 1, offset: .82 },
    { transform: 'translate(0, 0) rotate(0) scale(1)', opacity: 1 },
  ], { duration: 560, delay, easing: 'cubic-bezier(.16,.8,.25,1)', fill: 'backwards' })
}

export function makeReporter(exports) {
  const inputSize = 52
  const outputSize = 512
  const input = exports.blood_alloc(inputSize, 16) >>> 0
  const output = exports.blood_alloc(outputSize, 16) >>> 0
  if (!input || !output) throw Error('Could not allocate Blood memory')
  const decoder = new TextDecoder()
  return (seed, actions, balance, bet) => {
    if (actions.length > inputSize) throw Error('Too many actions')
    new Uint8Array(exports.memory.buffer, input, inputSize).set(actions)
    const length = Number(balance === undefined
      ? exports.blackjack_web(seed, input, actions.length, output, outputSize)
      : exports.blackjack_wager(seed, BigInt(balance), BigInt(bet), input, actions.length, output, outputSize))
    if (!length || length > outputSize) throw Error('Blood could not write a report')
    const bytes = new Uint8Array(exports.memory.buffer, output, length)
    return parseReport(decoder.decode(bytes))
  }
}

export function money(cents) {
  return `$${(cents / 100).toFixed(2)}`
}

export function betWithin(balance, wanted) {
  if (balance <= 0) return 0
  if (balance < 500) return balance
  if (wanted >= balance) return balance
  return Math.max(500, Math.floor(wanted / 500) * 500)
}

export function dealSteps(player, dealer) {
  return [
    { id: 'player-cards', cards: player.slice(0, 1) },
    { id: 'dealer-cards', cards: dealer.slice(0, 1) },
    { id: 'player-cards', cards: player.slice(0, 2) },
    { id: 'dealer-cards', cards: dealer.slice(0, 2) },
  ]
}

export function moneyFeedback(phase, balance, openingBalance, bet) {
  if (phase === 'playing') return null
  if (phase === 'dealer') {
    return { kind: 'out', title: 'Bet lost', detail: `−${money(bet)} · no payout`, movement: 0 }
  }
  if (phase === 'push') {
    return { kind: 'neutral', title: 'Bet returned', detail: `+${money(bet)} · no gain or loss`, movement: bet }
  }
  if (phase === 'player' || phase === 'blackjack') {
    const payout = balance - (openingBalance - bet)
    const net = balance - openingBalance
    return {
      kind: 'in', title: phase === 'blackjack' ? 'Blackjack payout!' : 'Winnings added',
      detail: `+${money(payout)} returned · +${money(net)} net`, movement: payout,
    }
  }
  return null
}

function wagerFeedback(bet) {
  return { kind: 'out', title: 'Bet placed', detail: `−${money(bet)} from bankroll`, movement: -bet }
}

function render(report, openingBalance, showMessage = true) {
  if (report.phase === 'error') throw Error(report.message)
  showCards('dealer-cards', report.dealer)
  showCards('player-cards', report.player)
  document.querySelector('#dealer-total').textContent = `(${report.dealerTotal})`
  document.querySelector('#player-total').textContent = `(${report.playerTotal})`
  let message = report.message
  if (report.phase !== 'playing' && report.balance !== undefined) {
    const change = report.balance - openingBalance
    if (change > 0) message += ` +${money(change)}`
    else if (change < 0) message += ` -${money(-change)}`
  }
  if (showMessage) document.querySelector('#message').textContent = message
  document.querySelector('#hit').disabled = report.phase !== 'playing'
  document.querySelector('#stand').disabled = report.phase !== 'playing'
  document.querySelector('#new').disabled = report.phase === 'playing'
}

async function start() {
  const message = document.querySelector('#message')
  const hit = document.querySelector('#hit')
  const stand = document.querySelector('#stand')
  const newRound = document.querySelector('#new')
  const deal = document.querySelector('#deal')
  const minus = document.querySelector('#minus')
  const plus = document.querySelector('#plus')
  const reset = document.querySelector('#reset')
  const deck = document.querySelector('#deck')
  const bankroll = document.querySelector('#bankroll')
  const wager = document.querySelector('#wager')
  const betting = document.querySelector('#betting')
  const lastTransaction = document.querySelector('#last-transaction')
  const moneyDelta = document.querySelector('#money-delta')
  const toastSlot = document.querySelector('#toast-slot')
  const toast = document.querySelector('#toast')
  const toastTitle = document.querySelector('#toast-title')
  const toastDetail = document.querySelector('#toast-detail')
  const toastIcon = document.querySelector('#toast-icon')
  const toastClose = document.querySelector('#toast-close')
  const moneyAnnouncement = document.querySelector('#money-announcement')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const wait = ms => new Promise(resolve => setTimeout(resolve, motion.matches ? 0 : ms))
  let toastTimer
  let toastHovered = false
  let toastFocused = false
  const hideToast = () => {
    clearTimeout(toastTimer)
    toast.hidden = true
    toastSlot.classList.remove('has-toast')
  }
  const scheduleToast = () => {
    clearTimeout(toastTimer)
    if (!toast.hidden && !toastHovered && !toastFocused) toastTimer = setTimeout(hideToast, 4500)
  }
  const showToast = event => {
    if (!event) return
    toast.dataset.kind = event.kind
    toastTitle.textContent = event.title
    toastDetail.textContent = event.detail
    toastIcon.textContent = event.kind === 'in' ? '↗' : event.kind === 'out' ? '↘' : '↔'
    toast.hidden = false
    toastSlot.classList.add('has-toast')
    scheduleToast()
    moneyAnnouncement.textContent = `${event.title}. ${event.detail}`
  }
  toastClose.addEventListener('click', hideToast)
  toast.addEventListener('mouseenter', () => { toastHovered = true; clearTimeout(toastTimer) })
  toast.addEventListener('mouseleave', () => { toastHovered = false; scheduleToast() })
  toast.addEventListener('focusin', () => { toastFocused = true; clearTimeout(toastTimer) })
  toast.addEventListener('focusout', () => { toastFocused = false; scheduleToast() })
  const showMoney = (value, event) => {
    bankroll.textContent = money(value)
    if (!event) return
    lastTransaction.dataset.kind = event.kind
    lastTransaction.textContent = `${event.title}: ${event.detail}`
    if (event.movement) {
      bankroll.classList.remove('money-in', 'money-out')
      void bankroll.offsetWidth
      bankroll.classList.add(event.movement > 0 ? 'money-in' : 'money-out')
      moneyDelta.textContent = `${event.movement > 0 ? '+' : '−'}${money(Math.abs(event.movement))}`
      moneyDelta.dataset.kind = event.movement > 0 ? 'in' : 'out'
      moneyDelta.classList.remove('float')
      void moneyDelta.offsetWidth
      moneyDelta.classList.add('float')
    }
    showToast(event)
  }
  try {
    const response = await fetch('./blackjack.wasm')
    if (!response.ok) throw Error(`Could not load blackjack.wasm (HTTP ${response.status}). Build it first.`)
    const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {})
    const exports = instance.exports
    if (typeof exports.__wasm_call_ctors === 'function') exports.__wasm_call_ctors()
    const report = makeReporter(exports)
    let balance = 5000
    let bet = 500
    let seed
    let actions = []
    let phase = 'betting'
    let openingBalance = 0
    let roundBet = 0
    const bettingScreen = () => {
      phase = 'betting'
      bet = betWithin(balance, bet)
      bankroll.textContent = money(balance)
      wager.textContent = money(bet)
      betting.hidden = false
      newRound.disabled = true
      hit.disabled = true
      stand.disabled = true
      deal.disabled = balance === 0
      minus.disabled = bet <= 500
      plus.disabled = bet >= balance
      reset.hidden = balance !== 0
      message.textContent = balance ? 'Choose your bet, then deal.' : "You're out of chips. Start over with $50."
    }
    const play = async () => {
      if (phase !== 'betting' || !bet || bet > balance) return
      phase = 'shuffling'
      document.querySelector('main').setAttribute('aria-busy', 'true')
      openingBalance = balance
      roundBet = bet
      const words = crypto.getRandomValues(new Uint32Array(2))
      seed = (BigInt(words[0]) << 32n) | BigInt(words[1])
      actions = []
      betting.hidden = true
      hit.disabled = true
      stand.disabled = true
      newRound.disabled = true
      showCards('player-cards', [])
      showCards('dealer-cards', [])
      document.querySelector('#player-total').textContent = ''
      document.querySelector('#dealer-total').textContent = ''
      message.textContent = 'Shuffling the deck...'
      deck.hidden = false
      deck.classList.add('shuffling')
      try {
        const result = report(seed, actions, openingBalance, roundBet)
        if (result.phase === 'error') throw Error(result.message)
        balance = openingBalance - roundBet
        showMoney(balance, wagerFeedback(roundBet))
        await wait(650)
        deck.classList.remove('shuffling')
        phase = 'dealing'
        message.textContent = 'Dealing cards...'
        bankroll.textContent = money(balance)
        const player = result.player
        const dealer = result.dealer
        const steps = dealSteps(player, dealer)
        for (const [index, step] of steps.entries()) {
          showCards(step.id, step.cards)
          await wait(index === steps.length - 1 ? 480 : 230)
        }
        phase = result.phase
        balance = result.balance
        render(result, openingBalance)
        const feedback = moneyFeedback(result.phase, balance, openingBalance, roundBet)
        if (feedback) showMoney(balance, feedback)
        else bankroll.textContent = money(balance)
        document.querySelector('main').setAttribute('aria-busy', 'false')
      } catch (error) {
        phase = 'betting'
        balance = openingBalance
        deck.classList.remove('shuffling')
        document.querySelector('main').setAttribute('aria-busy', 'false')
        bettingScreen()
        message.textContent = `Could not deal: ${error.message}`
      }
    }
    const act = async action => {
      if (phase !== 'playing') return
      try {
        const next = [...actions, action]
        const dealerCount = document.querySelector('#dealer-cards').children.length
        const result = report(seed, next, openingBalance, roundBet)
        if (result.phase === 'error') throw Error(result.message)
        actions = next
        balance = result.balance
        const dealerDraws = result.dealer.length - dealerCount
        phase = dealerDraws > 0 ? 'dealing' : result.phase
        if (dealerDraws > 0) {
          document.querySelector('main').setAttribute('aria-busy', 'true')
          message.textContent = 'Dealer is drawing...'
        }
        render(result, openingBalance, dealerDraws <= 0)
        if (dealerDraws > 0) {
          newRound.disabled = true
          await wait(560 + Math.max(0, dealerDraws - 1) * 110)
          phase = result.phase
          render(result, openingBalance)
          document.querySelector('main').setAttribute('aria-busy', 'false')
        }
        const feedback = moneyFeedback(result.phase, balance, openingBalance, roundBet)
        if (feedback) showMoney(balance, feedback)
        else bankroll.textContent = money(balance)
      } catch (error) {
        message.textContent = `Could not play: ${error.message}`
      }
    }
    hit.addEventListener('click', () => act(1))
    stand.addEventListener('click', () => act(2))
    deal.addEventListener('click', play)
    newRound.addEventListener('click', () => {
      if (phase === 'playing' || phase === 'shuffling' || phase === 'dealing') return
      showCards('player-cards', [])
      showCards('dealer-cards', [])
      document.querySelector('#player-total').textContent = ''
      document.querySelector('#dealer-total').textContent = ''
      bettingScreen()
    })
    minus.addEventListener('click', () => {
      if (phase !== 'betting') return
      bet = bet === balance && bet % 500 !== 0
        ? Math.floor(balance / 500) * 500
        : Math.max(500, bet - 500)
      bettingScreen()
    })
    plus.addEventListener('click', () => {
      if (phase !== 'betting') return
      bet = betWithin(balance, bet + 500)
      bettingScreen()
    })
    reset.addEventListener('click', () => {
      if (phase !== 'betting') return
      balance = 5000
      bet = 500
      bettingScreen()
      showMoney(balance, { kind: 'in', title: 'Fresh bankroll', detail: `+${money(balance)} to play again`, movement: balance })
    })
    bettingScreen()
  } catch (error) {
    message.textContent = `Could not start: ${error.message}`
    console.error(error)
  }
}

if (typeof document !== 'undefined') start()
