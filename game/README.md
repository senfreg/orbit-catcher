# Orbit Catcher — HTML5 game with on-chain scores (Stellar / Soroban)

A 60-second arcade game: catch stars (+10), crystals (+25) and novas (+50),
dodge asteroids (−15 and −1 hull, 3 hull total), chain catches for a combo
multiplier up to ×5. After the round, submit your score to a Soroban contract
on Stellar testnet and see the on-chain top-10 leaderboard.

**No wallet needed to play or to demo the on-chain flow.**

## Run it

Any static server, or just open `index.html` from disk (the Stellar SDK and
Freighter API are vendored locally in `vendor/`, so the game itself works
fully offline; only chain reads/writes need network).

```bash
cd game && python3 -m http.server 8000   # then open http://localhost:8000
```

Controls: ← → / A D, mouse, or touch-drag · P pause · M mute · Space start/restart.
Sound is synthesized with WebAudio — no audio files.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page, HUD, overlays (menu / pause / settlement+submit), leaderboard + chain panel |
| `style.css` | Dark space theme, responsive layout |
| `game.js` | Canvas game: entities, combo/difficulty ramp, particles, synth SFX, UI wiring |
| `chain.js` | Soroban integration: Freighter submit, demo-account submit, simulated fallback, `get_leaderboard` read via RPC simulation |
| `config.js` | **Contract ID + demo account live here** (see below) |
| `vendor/stellar-sdk.min.js` | @stellar/stellar-sdk 13.1.0 (vendored, offline-safe) |
| `vendor/freighter-api.min.js` | @stellar/freighter-api 4.1.0 (vendored) |
| `screenshots/` | Headless verification screenshots |

## Contract integration — what to fill in

Expected Soroban interface (Stellar testnet):

```rust
submit_score(player: Address, name: String, score: u32)
get_leaderboard() -> Vec<...>   // top entries, best first
```

1. Deploy the contract to testnet.
2. Paste its ID (`C...`, 56 chars) into `CONTRACT_ID` in `config.js`.
   That's the only required change — the badge flips to “Live · Stellar
   testnet”, submissions become real, and the leaderboard reads from chain.
3. Fund the built-in demo account once via Friendbot so wallet-less judges
   can submit (address + link are in `config.js`). It is a throwaway
   **testnet-only** account — never send it real funds.

Leaderboard entry parsing is tolerant: tuples `[name, score]` /
`[player, name, score]` and structs `{name, score, player}` all render.

## Submission paths (priority order)

1. **Freighter** — if the player connects, they sign `submit_score` themselves
   (`prepareTransaction` → Freighter `signTransaction` → `sendTransaction` → poll).
2. **Demo account** — no wallet: the built-in testnet account signs locally.
3. **Simulated** — contract not configured yet or the network call failed:
   the score is saved to `localStorage`, shown on the board, and the UI
   clearly labels it “Simulated submission” with the reason. Nothing is
   silently faked as on-chain.

Leaderboard reads use Soroban RPC `simulateTransaction` — no wallet,
signature, or fees required. If the chain read fails, the panel explains why
and falls back to locally saved scores.
