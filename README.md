# Orbit Catcher — On-Chain Arcade Scores on Stellar

A 60-second HTML5 arcade game where every high score is attested on the
Stellar blockchain. Catch stars, dodge asteroids, build your combo — then
submit your score to a Soroban smart contract that keeps a verifiable
top-10 leaderboard. No wallet? A built-in testnet demo account signs for
you, so anyone can play and post a real on-chain score in one click.

Built for **Stellar Hacks: Full Orbit** (DoraHacks).

## Play

Open `game/index.html` in a desktop browser (or serve the folder):

```bash
cd game && python3 -m http.server 8080   # then visit http://localhost:8080
```

- **Move:** ←/→ or A/D, mouse, or touch drag · **Pause:** P/Esc · **Mute:** M
- Catch stars (+10), crystals (+25) and novas (+50); asteroids cost 15
  points and 1 hull (you have 3). Consecutive catches raise your combo
  multiplier up to ×5. Speed and asteroid density ramp up over 60 seconds.
- At game over, enter a name and hit **Submit score on-chain**.

## How scores go on-chain

```
Browser game (Canvas + WebAudio, zero build step)
        │  @stellar/stellar-sdk (vendored)
        ▼
Soroban RPC (testnet) ──► OrbitScore contract
                            ├─ submit_score(player, name, score)
                            ├─ get_leaderboard()  → top 10
                            └─ get_player(address)
```

- **Reading the leaderboard** is a simulated (read-only) RPC call — no
  wallet, signature or fee needed.
- **Submitting** has three paths: Freighter wallet if connected; otherwise
  a throwaway testnet demo account signs so judges can verify the full
  flow; if the network is unreachable the UI falls back to a clearly
  labelled simulated submission (never fakes an on-chain record).
- The contract requires the player's own authorization
  (`player.require_auth()`), stores each player's best score / games
  played / last-played timestamp in persistent storage, maintains the
  top-10 board in instance storage, and emits a `ScoreSubmitted` event.

## Deployed contract (Stellar testnet)

| | |
|---|---|
| Contract | `CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534` |
| Deploy tx | `255ea9971115ad280f8b453742329f781ebb1909e610e7e560307cff8faa62d1` |
| First score tx | `c56ebd8c7978ba354a28017a20d694aa9692382434c1e50d91051f46da910d3f` |

Explorer: https://stellar.expert/explorer/testnet/contract/CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534

## Repository layout

```
game/       HTML5 game (index.html, game.js, chain.js, config.js, vendor SDKs)
contract/   Soroban contract (Rust, soroban-sdk 30) + tests + DEPLOYMENT.md
```

## Build & test the contract

```bash
cd contract
cargo test                 # 5 unit tests
stellar contract build     # → wasm
stellar contract deploy --wasm target/wasm32v1-none/release/orbit_score.wasm \
  --source <your-testnet-identity> --network testnet
```

## Why Stellar

Arcade leaderboards are a perfect fit for Stellar: ~5-second finality,
fees so low a score submission costs a fraction of a cent, and Soroban
contracts that make the board tamper-evident — anyone can audit every
score, and no server can quietly rewrite history. The same pattern
extends to tournament prizes, seasonal rewards and cross-game reputation.
