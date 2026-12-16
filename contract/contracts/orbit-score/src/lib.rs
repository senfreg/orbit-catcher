//! OrbitScore — on-chain score attestation + leaderboard for Soroban.
//!
//! Players submit scores for a game; the contract keeps each player's
//! best score, total games played and last-played timestamp in
//! persistent storage, and maintains a top-10 leaderboard (sorted by
//! best score, descending) in instance storage. Every submission emits
//! a `ScoreSubmitted` event so indexers / frontends can follow along.

#![no_std]

use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, Address, Env, String, Vec,
};

/// Maximum number of entries kept on the leaderboard.
const MAX_LEADERBOARD: u32 = 10;

/// TTL bump applied to storage entries on every write (in ledgers,
/// ~5s each): keep entries alive for roughly 30+ days at a time.
const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND_TO: u32 = 535_680; // ~31 days of ledgers

/// A player's attested record.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PlayerRecord {
    /// Player account address.
    pub player: Address,
    /// Display name from the player's most recent submission.
    pub name: String,
    /// Best (highest) score ever submitted by this player.
    pub best_score: u32,
    /// Total number of scores submitted by this player.
    pub games_played: u32,
    /// Ledger timestamp of the most recent submission.
    pub last_played: u64,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// PlayerRecord for one player address (persistent storage).
    Player(Address),
    /// Vec<PlayerRecord>, top players sorted by best_score desc
    /// (instance storage).
    Leaderboard,
}

/// Emitted on every successful `submit_score`.
#[contractevent]
#[derive(Clone, Debug, PartialEq)]
pub struct ScoreSubmitted {
    #[topic]
    pub player: Address,
    pub name: String,
    /// Score submitted in this call.
    pub score: u32,
    /// Player's best score after this call.
    pub best_score: u32,
    /// Player's total games after this call.
    pub games_played: u32,
}

#[contract]
pub struct OrbitScore;

#[contractimpl]
impl OrbitScore {
    /// Submit a score for `player`. Requires `player`'s authorization,
    /// so nobody can forge scores for someone else.
    ///
    /// Updates the player's best score / games played / last-played
    /// timestamp, refreshes the top-10 leaderboard, emits a
    /// `ScoreSubmitted` event, and returns the player's updated record.
    pub fn submit_score(env: Env, player: Address, name: String, score: u32) -> PlayerRecord {
        player.require_auth();

        let now = env.ledger().timestamp();
        let key = DataKey::Player(player.clone());

        let previous: Option<PlayerRecord> = env.storage().persistent().get(&key);
        let (best_score, games_played) = match &previous {
            Some(record) => (
                if score > record.best_score {
                    score
                } else {
                    record.best_score
                },
                record.games_played + 1,
            ),
            None => (score, 1),
        };

        let record = PlayerRecord {
            player: player.clone(),
            name: name.clone(),
            best_score,
            games_played,
            last_played: now,
        };

        env.storage().persistent().set(&key, &record);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        Self::update_leaderboard(&env, &record);

        ScoreSubmitted {
            player,
            name,
            score,
            best_score,
            games_played,
        }
        .publish(&env);

        record
    }

    /// Current top-10 leaderboard, sorted by best score descending.
    /// Empty before the first submission.
    pub fn get_leaderboard(env: Env) -> Vec<PlayerRecord> {
        env.storage()
            .instance()
            .get(&DataKey::Leaderboard)
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// A single player's record, or `None` if they never submitted.
    pub fn get_player(env: Env, player: Address) -> Option<PlayerRecord> {
        env.storage().persistent().get(&DataKey::Player(player))
    }

    /// Insert/reposition `record` in the leaderboard, keeping at most
    /// MAX_LEADERBOARD entries sorted by best_score descending.
    fn update_leaderboard(env: &Env, record: &PlayerRecord) {
        let mut board = Self::get_leaderboard(env.clone());

        // Drop the player's stale entry, if any.
        let mut i = 0;
        while i < board.len() {
            if board.get(i).unwrap().player == record.player {
                board.remove(i);
                break;
            }
            i += 1;
        }

        // Insert before the first entry with a strictly lower score,
        // so ties keep the earlier achiever ahead.
        let mut pos = board.len();
        let mut j = 0;
        while j < board.len() {
            if record.best_score > board.get(j).unwrap().best_score {
                pos = j;
                break;
            }
            j += 1;
        }
        board.insert(pos, record.clone());

        while board.len() > MAX_LEADERBOARD {
            board.pop_back();
        }

        env.storage()
            .instance()
            .set(&DataKey::Leaderboard, &board);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

mod test;
