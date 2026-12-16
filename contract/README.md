# OrbitScore

On-chain score attestation + leaderboard contract for Stellar / Soroban,
built for the DoraHacks Stellar hackathon.

Players submit game scores; the contract keeps each player's best score,
total games played and last-played timestamp in persistent storage, and
maintains a top-10 leaderboard sorted by best score (descending).
Every submission emits a `ScoreSubmitted` event.

## Interface

| Function | Description |
| --- | --- |
| `submit_score(player: Address, name: String, score: u32) -> PlayerRecord` | Submit a score. Requires `player` authorization. Updates best score / games / timestamp, refreshes the leaderboard, emits `ScoreSubmitted`. |
| `get_leaderboard() -> Vec<PlayerRecord>` | Top 10 players by best score, descending. |
| `get_player(player: Address) -> Option<PlayerRecord>` | One player's record, or `None` if they never submitted. |

`PlayerRecord { player, name, best_score, games_played, last_played }`

## Develop

```sh
cargo test                 # unit tests (host)
stellar contract build     # compile to wasm32v1-none
```

## Deploy (testnet)

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the deployed testnet contract
address, example invocations and transaction hashes.
