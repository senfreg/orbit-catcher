#![cfg(test)]

extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, Events, Ledger};
use soroban_sdk::{Address, Env, String};

fn setup() -> (Env, OrbitScoreClient<'static>) {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(OrbitScore, ());
    let client = OrbitScoreClient::new(&env, &contract_id);
    (env, client)
}

fn name(env: &Env, s: &str) -> String {
    String::from_str(env, s)
}

#[test]
fn submit_and_read_back() {
    let (env, client) = setup();
    env.ledger().with_mut(|l| l.timestamp = 1_700_000_000);

    let alice = Address::generate(&env);
    let record = client.submit_score(&alice, &name(&env, "Alice"), &420);

    // A ScoreSubmitted event was emitted by that invocation.
    assert_eq!(env.events().all().events().len(), 1);

    assert_eq!(record.best_score, 420);
    assert_eq!(record.games_played, 1);
    assert_eq!(record.last_played, 1_700_000_000);
    assert_eq!(record.name, name(&env, "Alice"));

    // get_player returns the same record; unknown player -> None.
    assert_eq!(client.get_player(&alice), Some(record.clone()));
    let stranger = Address::generate(&env);
    assert_eq!(client.get_player(&stranger), None);

    // Leaderboard has exactly this entry.
    let board = client.get_leaderboard();
    assert_eq!(board.len(), 1);
    assert_eq!(board.get(0).unwrap(), record);
}

#[test]
fn best_score_kept_and_games_counted() {
    let (env, client) = setup();
    let bob = Address::generate(&env);

    env.ledger().with_mut(|l| l.timestamp = 100);
    client.submit_score(&bob, &name(&env, "Bob"), &300);

    // Lower score later: best stays, games +1, timestamp/name refresh.
    env.ledger().with_mut(|l| l.timestamp = 200);
    let record = client.submit_score(&bob, &name(&env, "Bobby"), &150);
    assert_eq!(record.best_score, 300);
    assert_eq!(record.games_played, 2);
    assert_eq!(record.last_played, 200);
    assert_eq!(record.name, name(&env, "Bobby"));

    // Higher score raises the best.
    env.ledger().with_mut(|l| l.timestamp = 300);
    let record = client.submit_score(&bob, &name(&env, "Bobby"), &999);
    assert_eq!(record.best_score, 999);
    assert_eq!(record.games_played, 3);

    // Still a single leaderboard entry for Bob.
    let board = client.get_leaderboard();
    assert_eq!(board.len(), 1);
    assert_eq!(board.get(0).unwrap().best_score, 999);
}

#[test]
fn leaderboard_sorted_descending() {
    let (env, client) = setup();
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    let c = Address::generate(&env);

    client.submit_score(&a, &name(&env, "A"), &100);
    client.submit_score(&b, &name(&env, "B"), &500);
    client.submit_score(&c, &name(&env, "C"), &300);

    let board = client.get_leaderboard();
    assert_eq!(board.len(), 3);
    assert_eq!(board.get(0).unwrap().player, b);
    assert_eq!(board.get(1).unwrap().player, c);
    assert_eq!(board.get(2).unwrap().player, a);

    // A overtakes everyone with a new best; order updates, no dupes.
    client.submit_score(&a, &name(&env, "A"), &600);
    let board = client.get_leaderboard();
    assert_eq!(board.len(), 3);
    assert_eq!(board.get(0).unwrap().player, a);
    assert_eq!(board.get(0).unwrap().best_score, 600);
    assert_eq!(board.get(1).unwrap().player, b);
}

#[test]
fn leaderboard_capped_at_top_10() {
    let (env, client) = setup();

    // 12 players with scores 10, 20, ..., 120.
    let mut players = std::vec::Vec::new();
    for i in 1..=12u32 {
        let p = Address::generate(&env);
        client.submit_score(&p, &name(&env, "P"), &(i * 10));
        players.push(p);
    }

    let board = client.get_leaderboard();
    assert_eq!(board.len(), 10);
    // Highest first, lowest two (10 and 20) pushed off the board.
    assert_eq!(board.get(0).unwrap().best_score, 120);
    assert_eq!(board.get(9).unwrap().best_score, 30);

    // ...but their personal records still exist.
    let lowest = client.get_player(&players[0]).unwrap();
    assert_eq!(lowest.best_score, 10);
}

#[test]
#[should_panic]
fn submit_requires_player_auth() {
    // No mock_all_auths here: submitting for someone else must fail.
    let env = Env::default();
    let contract_id = env.register(OrbitScore, ());
    let client = OrbitScoreClient::new(&env, &contract_id);

    let alice = Address::generate(&env);
    client.submit_score(&alice, &name(&env, "Alice"), &1);
}
