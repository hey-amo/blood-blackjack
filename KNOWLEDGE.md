# Blood and blackjack knowledge base

This is a living reference for building a small browser blackjack game in Blood.
It separates what is verified in this project from ideas for the game. The
official language and tooling are pre-alpha and can change; if a command or
example disagrees with your installed version, trust the local guides and
compiler and record the difference here.

## Project and tooling

- The repository root is `blood-blackjack/`. The Blood package is in
  [`blackjack/`](blackjack/), not at the root.
- [`blackjack/package.blood`](blackjack/package.blood) declares the package
  `blackjack`, version `0.1.0`, and entry `blackjack.main`.
- [`blackjack/main.blood`](blackjack/main.blood) holds the cards, scoring,
  seeded shuffle, round state, dealer rules, browser export, and Blood tests.
- [`blackjack/AGENTS.md`](blackjack/AGENTS.md) is generated package guidance.
  It points to `blood guide`, `blood guide std`, `blood guide list`,
  `blood check`, and `blood test`.
- The installed version observed for this setup was Blood `0.0.28`. The binary
  was found at `~/.blood/bin/blood`; that directory was not on this shell's
  `PATH`. The export below is for macOS shells such as zsh/bash.

From the repository root:

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood --version
cd blackjack
blood guide
blood guide list
blood guide std
blood test
blood check
blood lint
blood run
```

`blood test` runs tests; `blood check` checks the package; `blood lint` is the
skill's finish gate; `blood run` runs the package entry. The official skill
also recommends `blood build` for binaries. `blood test main.blood` targets
the blackjack tests; `blood check` checks the package. The browser build and
adapter tests are documented in the [README](README.md).

## Blood basics for a Swift developer

These are deliberately short comparisons, not promises of identical semantics.
The current program and the installed `blood guide language`,
`blood guide ownership`, and `blood guide effects` are the reference points.

| Topic | Blood | Swift comparison |
| --- | --- | --- |
| Namespaces | `namespace blackjack`; refer to public items by qualified name, e.g. `blackjack.score`. No imports. | Roughly like module/type qualification, but there is no `import` syntax here. |
| Functions | `pub fn greet() -> str { "hi" }` | `func greet() -> String { "hi" }`; `pub` exports the definition. |
| Types | `str`, `bool`, `u64`, `i64`, `Vec<T>`, `Option<T>` | Roughly `String`, `Bool`, `UInt64`, `Int64`, `Array<T>`, `Optional<T>`. |
| Mutation | `let n: u64 = 0` is mutable; `mut` is for parameters/call sites. | Unlike Swift, do not use `let mut` or assume `let` means immutable. |
| Structs | `pub struct Card { rank: u64 }` | Similar to `struct Card { let rank: UInt64 }`, but Blood's field rules and ownership differ. |
| Enums | `pub enum Action { Hit, Stand }`; `Action.Hit` or `.Hit` when the type is known. | Similar to `enum Action { case hit, stand }`; Blood uses leading-dot variants and `.` rather than `::`. |
| Optionals | `.Some(x)`, `.None`; `if x is .Some(v) { ... }` | Roughly `.some(x)`, `.none`, and `if case let .some(v) = x`. |
| Ownership | Plain parameters borrow; `mut` is an exclusive borrow, `move` takes ownership; repeat `mut`/`move` at call sites as required. Dot calls automatically apply `mut` to the receiver. | Think of Swift's value semantics as a starting point only; Blood has explicit ownership and borrowing rules. |
| Errors | `needs { S }` declares services; `fails { E }` declares errors; `?` propagates and `??` supplies a default. | `throws` is a loose comparison, but `needs` is distinct and `??` is not Swift's optional-only operator. |
| Tests | `test "name" { assert condition }` | Similar intent to XCTest assertions, but tests are top-level Blood blocks. |

Useful syntax to remember:

- The `main()` return type can be `()` (no value) or `u8` (an exit code).
  This project's `main()` returns `()` and declares `std.sys.Stdio`,
  `std.sys.IoError`, and `NotFound`.
- Use `//` or `///` comments; `/* */` is not accepted. There are no trailing
  semicolons in the idiomatic examples.
- A block's final expression is its value. `if` and `match` can be expressions.
  `match` must cover all cases. A top-level `match` is not a valid item.
- `for i in 0..n` excludes `n`; `1..=n` includes `n`.
- Use `s.push(t)` to append to a string; `+` is not a string concatenation
  operator. Use `"$name"` or `"${card.rank}"` for interpolation.
- Use `v.push(x)` to add an item to a `Vec`, `v.len()` for its length, and
  `v.get_view(i)` / `v.get_cloned(i)` when absence is normal. `v[i]` traps
  if the index is out of bounds. `[]` is the idiomatic empty vector when the
  type is known.
- `@derive(Copy)` opts into bitwise copying; use `.clone()` when you need an
  independent copy of an owned value. Views do not keep the borrowed storage
  alive. Read `blood guide ownership` before modeling shared state.

### `@derive` and `Vec` in this project

- `@derive(...)` asks the compiler to generate trait implementations. It is
  similar to Swift's `: Equatable` or `: CustomStringConvertible`, but Blood
  generates the implementation instead of having you write it. `Eq` enables
  `==` and `!=`; `Copy` marks a value as safe to copy bitwise; `Show` enables
  debug/string formatting. `Card` can derive all three because its fields
  (`Suit` and `Rank`) implement them too. These do not define blackjack rules.
- `Vec<Card>` is Blood's growable, owned array: roughly Swift's `[Card]` or
  `Array<Card>`, not a mathematical vector. `cards.push(card)` appends,
  `cards.len()` counts, and `cards[i]` indexes (out of bounds traps).
  `[Card]` is a borrowed slice, not an owned array; `score(cards: [Card])`
  accepts a `Vec<Card>` without copying it.
- [`shuffled_deck(seed)`](blackjack/main.blood) calls `std.rand.seeded(seed)`
  and `rng.shuffle(mut cards.view_of_mut())`. The seed makes the shuffle
  repeatable: the same seed gives the same order, and a different seed can
  give a different order. The deck still contains all 52 distinct cards.

## MVP browser implementation

- `Game.new(seed)` starts a round from a fresh shuffled deck. `Game.hit()` and
  `Game.stand()` update the round; `Game.apply(.Hit)` / `Game.apply(.Stand)`
  dispatch the actions. `replay(seed, actions)` reconstructs a round from its
  seed and action history so no mutable global is needed across Wasm calls.
- The HTML/JavaScript host is in [`blackjack/web/`](blackjack/web/). It calls
  `blackjack_web`, which returns a `|`-separated report. The browser stores
  only the seed and action history; Blood decides totals, dealer play, and
  outcomes. The host generates a random 64-bit seed for each new round.
- The dealer's second card is sent as `?` while the phase is `Playing`. The
  dealer stands on all 17s, and a player hit to 21 automatically stands.
- `blackjack_wager` accepts bankroll and bet in cents, validates the wager,
  and reports the balance after payouts. Natural blackjack returns stake plus
  3:2 winnings; ordinary wins return stake plus 1:1 winnings; pushes return
  stake. The browser starts at 5000 cents ($50), defaults to 500 cents ($5),
  and allows an all-in remainder below $5 or not divisible by $5.
- The browser shows explicit shuffling and dealing states, animates each card,
  and respects `prefers-reduced-motion`.
- Build and run instructions are in the [README](README.md).

## Browser and HTML5 direction

Blood's [official README](https://github.com/anomalyco/blood#readme) says it
compiles to native code and WebAssembly. The [official `ui.web` package](https://github.com/anomalyco/blood/tree/dev/pkg/ui/web)
is a browser host adapter for `ui.App`: it provides a Blood-side `Surface` and
JavaScript modules for the WebAssembly window, rendering, and input. The
installed `blood guide ui` identifies `ui.web.Surface<Msg>` as the web entry
and `ui.App<Msg>` as the app type. The MVP instead uses a small direct Wasm
export and ordinary HTML controls; it does not depend on `ui.web`.

- The HTML/JavaScript browser host is a thin adapter, not a second copy of the
  rules. `ui.web` is an alternative if the project later needs Blood-rendered
  canvas controls; its README describes an overlay canvas and DOM editor bridge.
- The [official targets guide](https://github.com/anomalyco/blood/blob/dev/docs/targets.md)
  lists `wasm32-unknown` as the tested WebAssembly target and says Wasm links
  need `wasm-ld`; on macOS it suggests `brew install llvm lld` or setting
  `BLOOD_CC` / `BLOOD_WASM_LD`. Do not install anything without checking what
  is missing.
- Use `blood guide ui` and `blood guide ffi` for local documentation; consult
  the `ui.web` README and package manifest when deciding how to wire the host.
  The manifest currently lists `ui`, `ui.authority`, `ui.doc`, and `abi`;
  inspect the version-matched source before copying dependency or FFI settings.
- The project verifies native rules tests, a Wasm build, and browser-adapter
  tests. Use `blood build --help` for the installed compiler's flags; the
  official guide documents `--target wasm32-unknown`.

## MVP status and possible extensions

The MVP implements a 52-card deck, alternating initial deal, scoring, natural
blackjack, Hit, Stand, dealer play, pushes, and New Round. Blood tests cover
fixed hands and seeded shuffles; browser-adapter tests exercise the Wasm export.

Possible later additions are a win/loss tally, splitting, doubling, insurance,
or surrender. Betting/chips are implemented; the others are not part of the MVP.

## References and working habits

- [Official Blood skill](https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md):
  workflow, current idioms, and CLI commands.
- [Official language reference](https://github.com/anomalyco/blood/blob/dev/skills/blood/references/language.md)
  and [guide index](https://github.com/anomalyco/blood/blob/dev/docs/guide/README.md).
- Before adding a reusable helper, the skill recommends `blood pkg search <kw>`
  and `blood map --sig 'std.*<kw>*'`; prefer an existing helper. Run the
  checks from `blackjack/`, not from the repository root.
- Keep new discoveries here when they are verified, especially syntax that
  differs from Swift, browser setup steps, or version-dependent behavior.
