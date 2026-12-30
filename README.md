# blood-blackjack

A simple blackjack game written in Blood lang.

Start with the [Blood and blackjack knowledge base](KNOWLEDGE.md) for project
setup, language basics, Swift comparisons, and a browser-game roadmap.

## Play in the browser

From the repository root:

```sh
cd blackjack
blood test main.blood
blood check
blood lint main.blood
blood build blackjack.main --dev --target wasm32-unknown --emit cdylib -o web/blackjack.wasm
python3 -m http.server 8000 --directory web
```

Open <http://localhost:8000>. The Wasm build needs `wasm-ld` (on macOS:
`brew install lld`). The `web/blackjack.wasm` output is generated and ignored
by Git. To run the browser-adapter tests after building:

```sh
node --test web/game.test.js
```

The MVP is one player versus the dealer, with a fresh shuffled 52-card deck
each round. Start with $50 in play chips, choose a bet, and press Deal. Use
Hit, Stand, and New Round; there is no doubling, splitting, insurance, or
surrender. The dealer stands on all 17s. A natural blackjack pays 3:2 and
beats a three-card 21; ordinary wins pay 1:1 and equal totals return the bet.
The browser animates shuffling and deals cards from the deck to each hand in
alternating order; dealer draws are staggered too. It respects reduced-motion
settings.
Bet placement, payouts, and losses also show a dismissible toast and a persistent
last-transaction message; bankroll changes are highlighted visually.
