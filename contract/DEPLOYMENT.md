# OrbitScore — Testnet Deployment

Deployed 2026-12-16 to Stellar **testnet** (zero cost, friendbot-funded).

| Item | Value |
| --- | --- |
| Contract ID | `CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534` |
| Network | Stellar testnet (`Test SDF Network ; September 2015`, protocol 30) |
| Deployer / player public key | `GAW4KZPWNISNDNO6ODA5AP5IFTY6YCK6JXRGJUDMGIJG7ST3UPKN7ALW` |
| Local identity name | `orbit-deployer` (secret stays in local stellar config only) |
| Contract alias | `orbit-score-testnet` |
| Wasm | `target/wasm32v1-none/release/orbit_score.wasm`, 4,216 bytes |
| Wasm hash | `64c70fb3fec52fbd5bbc2fced61a216ac9834110bdbf213617be8bf982e30fd0` |
| SDK / CLI | soroban-sdk 30.0.0 / stellar CLI 30.1.0 |

## Transactions

| Step | Hash |
| --- | --- |
| Friendbot funding | `f18d2f5862896ab70a276c1adc2f32ff1f093341637c05bcb300196ab2e20b20` |
| Wasm upload | `ec3fec2433424ada1767826bcf8f5da1bef84d7b9999a3cd26d6018a7321304b` |
| Contract deploy | `255ea9971115ad280f8b453742329f781ebb1909e610e7e560307cff8faa62d1` |
| First `submit_score` (name `Z`, score `2026`) | `c56ebd8c7978ba354a28017a20d694aa9692382434c1e50d91051f46da910d3f` |

Explorer: https://stellar.expert/explorer/testnet/contract/CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534
Lab: https://lab.stellar.org/r/testnet/contract/CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534

## Verified on-chain

`submit_score` returned (and emitted a `ScoreSubmitted` event):

```json
{"best_score":2026,"games_played":1,"last_played":1797420404,"name":"Z","player":"GAW4KZPWNISNDNO6ODA5AP5IFTY6YCK6JXRGJUDMGIJG7ST3UPKN7ALW"}
```

`get_leaderboard` read back:

```json
[{"best_score":2026,"games_played":1,"last_played":1797420404,"name":"Z","player":"GAW4KZPWNISNDNO6ODA5AP5IFTY6YCK6JXRGJUDMGIJG7ST3UPKN7ALW"}]
```

## Reproduce / invoke

```sh
# build + test
cargo test
stellar contract build

# identity (testnet, friendbot-funded)
stellar keys generate orbit-deployer --network testnet --fund

# deploy
stellar contract deploy \
  --wasm target/wasm32v1-none/release/orbit_score.wasm \
  --source-account orbit-deployer \
  --network testnet \
  --alias orbit-score-testnet

# submit a score (player must authorize; here player == source account)
stellar contract invoke \
  --id CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534 \
  --source-account orbit-deployer \
  --network testnet \
  -- submit_score \
  --player GAW4KZPWNISNDNO6ODA5AP5IFTY6YCK6JXRGJUDMGIJG7ST3UPKN7ALW \
  --name Z --score 2026

# read the leaderboard
stellar contract invoke \
  --id CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534 \
  --source-account orbit-deployer \
  --network testnet \
  -- get_leaderboard

# read one player
stellar contract invoke \
  --id CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534 \
  --source-account orbit-deployer \
  --network testnet \
  -- get_player \
  --player GAW4KZPWNISNDNO6ODA5AP5IFTY6YCK6JXRGJUDMGIJG7ST3UPKN7ALW
```

> Note for this VM: the stellar CLI does not honour the egress-proxy
> environment variables, so the commands above were actually run with
> `--rpc-url http://127.0.0.1:8899 --network-passphrase 'Test SDF Network ; September 2015'`
> pointing at a local forwarder to `https://soroban-testnet.stellar.org`,
> and friendbot funding was requested via its HTTP API. On a normal
> network `--network testnet` works as shown. The deployer secret key /
> seed phrase exists only in the local stellar config
> (`~/.config/stellar`) and is intentionally not recorded here.
