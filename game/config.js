// ============================================================
// Orbit Catcher — chain configuration
// ------------------------------------------------------------
// TODO (contract team): paste the deployed Soroban contract ID
// into CONTRACT_ID below. Everything else is ready to go.
//
// Expected contract interface (Soroban, Stellar testnet):
//   submit_score(player: Address, name: String, score: u32)
//   get_leaderboard() -> Vec<...>   (top entries, best first)
//
// Until CONTRACT_ID is set, the game runs fully in DEMO mode:
// playable with no wallet, scores are recorded locally and the
// submit flow is simulated (clearly labelled in the UI).
// ============================================================
window.ORBIT_CONFIG = {
  // Soroban contract ID on Stellar testnet, e.g. "CABC...XYZ" (56 chars).
  // Leave empty for demo mode.
  CONTRACT_ID: "CATANTZZNUXFLR73ME3WNTIYZHGXXAUPQUKKJGLH4C7L2MJYEPWS4534",

  // Soroban RPC + network (Stellar testnet)
  RPC_URL: "https://soroban-testnet.stellar.org",
  HORIZON_URL: "https://horizon-testnet.stellar.org",
  NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
  NETWORK_NAME: "Stellar Testnet",
  EXPLORER_TX_URL: "https://stellar.expert/explorer/testnet/tx/",

  // ----------------------------------------------------------
  // DEMO account (TESTNET ONLY — never use on mainnet, never
  // send real funds to it). Judges without a wallet can submit
  // scores signed by this throwaway account so the on-chain
  // flow works end-to-end. Before the demo, fund it once with
  // testnet XLM via Friendbot:
  //   https://friendbot.stellar.org/?addr=<DEMO_PUBLIC_KEY>
  // If it is unfunded / the contract is not configured yet, the
  // UI falls back to a clearly-labelled simulated submission.
  // ----------------------------------------------------------
  DEMO_PUBLIC_KEY: "GCKVGHOVSGCSTALYVG434LIM7NSOK2JOT26ALGS7I4YTSCC55D2SXN32",
  DEMO_SECRET_KEY: "SBIA6MK4YWUPV7WRB6POVSGAAFSIT2L6RRT6ORSLTLHIHYSPBAJ5UKUH",

  GAME_SECONDS: 60,
};
