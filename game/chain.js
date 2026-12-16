// ============================================================
// Orbit Catcher — Stellar / Soroban integration layer
//
// Contract interface (testnet):
//   submit_score(player: Address, name: String, score: u32)
//   get_leaderboard() -> Vec<entry>   (best first)
//
// Three submission paths, in priority order:
//   1. Freighter wallet (judge/player signs as themselves)
//   2. Built-in DEMO testnet account (no wallet needed)
//   3. Simulated local record (contract not configured yet, or
//      the network call failed) — always labelled as simulated.
//
// Leaderboard reads use Soroban RPC `simulateTransaction`, which
// needs no wallet, no signature and no fees.
// ============================================================
(function () {
  "use strict";
  const CFG = window.ORBIT_CONFIG || {};
  const Sdk = window.StellarSdk || null;
  const Freighter = window.freighterApi || null;

  let walletAddress = null; // set after Freighter connect

  const isConfigured = () =>
    typeof CFG.CONTRACT_ID === "string" && /^C[A-Z2-7]{55}$/.test(CFG.CONTRACT_ID.trim());

  function rpc() {
    return new Sdk.rpc.Server(CFG.RPC_URL, { allowHttp: CFG.RPC_URL.startsWith("http://") });
  }

  // ---------- local (demo) leaderboard ----------
  const LS_KEY = "orbit-catcher-local-scores-v1";
  function localScores() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || "[]"); } catch (e) { return []; }
  }
  function saveLocalScore(entry) {
    const list = localScores();
    list.push(entry);
    list.sort((a, b) => b.score - a.score);
    try { localStorage.setItem(LS_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) { /* private mode */ }
    return list;
  }

  // ---------- Freighter ----------
  async function freighterAvailable() {
    if (!Freighter || !Freighter.isConnected) return false;
    try {
      const r = await Freighter.isConnected();
      return !!(r && (r.isConnected === true || r === true));
    } catch (e) { return false; }
  }

  async function connectWallet() {
    if (!Freighter) throw new Error("Freighter API not loaded.");
    if (!(await freighterAvailable()))
      throw new Error("Freighter extension not detected. Install it from freighter.app, or just play — the demo account can submit for you.");
    let address = null;
    if (Freighter.requestAccess) {
      const r = await Freighter.requestAccess();
      if (r && r.error) throw new Error(r.error.message || String(r.error));
      address = r && r.address;
    }
    if (!address && Freighter.getAddress) {
      const r = await Freighter.getAddress();
      if (r && r.error) throw new Error(r.error.message || String(r.error));
      address = r && r.address;
    }
    if (!address) throw new Error("Freighter did not return an address.");
    walletAddress = address;
    return address;
  }

  // ---------- leaderboard read (simulate, no wallet) ----------
  function normalizeEntries(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      let name = "Anonymous", score = 0, player = "";
      if (Array.isArray(item)) {
        // tuple shapes: [name, score] or [player, name, score]
        if (item.length >= 3) { player = String(item[0]); name = String(item[1]); score = Number(item[2]); }
        else if (item.length === 2) { name = String(item[0]); score = Number(item[1]); }
      } else if (item && typeof item === "object") {
        name = String(item.name ?? item.player_name ?? "Anonymous");
        score = Number(item.score ?? item.points ?? 0);
        player = String(item.player ?? item.address ?? "");
      }
      if (Number.isFinite(score)) out.push({ name: name || "Anonymous", score, player });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 10);
  }

  async function getLeaderboard() {
    if (!isConfigured())
      return { ok: false, source: "demo", reason: "contract-not-configured", entries: localScores().slice(0, 10) };
    if (!Sdk)
      return { ok: false, source: "demo", reason: "sdk-not-loaded", entries: localScores().slice(0, 10) };
    try {
      const server = rpc();
      const contract = new Sdk.Contract(CFG.CONTRACT_ID.trim());
      // Simulation needs a source account object but no signature/fees.
      const source = new Sdk.Account(CFG.DEMO_PUBLIC_KEY, "0");
      const tx = new Sdk.TransactionBuilder(source, {
        fee: Sdk.BASE_FEE, networkPassphrase: CFG.NETWORK_PASSPHRASE,
      }).addOperation(contract.call("get_leaderboard")).setTimeout(30).build();
      const sim = await server.simulateTransaction(tx);
      if (Sdk.rpc.Api.isSimulationError(sim))
        throw new Error("Simulation error: " + (sim.error || "unknown"));
      const raw = sim.result && sim.result.retval
        ? Sdk.scValToNative(sim.result.retval) : [];
      return { ok: true, source: "chain", entries: normalizeEntries(raw) };
    } catch (e) {
      return { ok: false, source: "demo", reason: String(e && e.message || e), entries: localScores().slice(0, 10) };
    }
  }

  // ---------- submit ----------
  function buildSubmitTx(sourceAccount, playerAddress, name, score) {
    const contract = new Sdk.Contract(CFG.CONTRACT_ID.trim());
    return new Sdk.TransactionBuilder(sourceAccount, {
      fee: Sdk.BASE_FEE, networkPassphrase: CFG.NETWORK_PASSPHRASE,
    }).addOperation(contract.call(
      "submit_score",
      Sdk.nativeToScVal(playerAddress, { type: "address" }),
      Sdk.nativeToScVal(name, { type: "string" }),
      Sdk.nativeToScVal(score, { type: "u32" })
    )).setTimeout(60).build();
  }

  async function sendAndWait(server, signedTx) {
    const sent = await server.sendTransaction(signedTx);
    if (sent.status === "ERROR")
      throw new Error("Network rejected the transaction: " + JSON.stringify(sent.errorResult || sent));
    let result = await server.getTransaction(sent.hash);
    for (let i = 0; i < 20 && result.status === "NOT_FOUND"; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      result = await server.getTransaction(sent.hash);
    }
    if (result.status !== "SUCCESS")
      throw new Error("Transaction did not succeed (status: " + result.status + "). Hash: " + sent.hash);
    return sent.hash;
  }

  async function submitWithFreighter(name, score) {
    const server = rpc();
    const account = await server.getAccount(walletAddress);
    const tx = buildSubmitTx(account, walletAddress, name, score);
    const prepared = await server.prepareTransaction(tx); // simulate + assemble auth/footprint
    const signed = await Freighter.signTransaction(prepared.toXDR(), {
      networkPassphrase: CFG.NETWORK_PASSPHRASE, address: walletAddress,
    });
    if (signed && signed.error) throw new Error(signed.error.message || String(signed.error));
    const xdr = signed && (signed.signedTxXdr || signed.signedTransaction || signed);
    const signedTx = Sdk.TransactionBuilder.fromXDR(xdr, CFG.NETWORK_PASSPHRASE);
    const hash = await sendAndWait(server, signedTx);
    return { mode: "freighter", hash, player: walletAddress };
  }

  async function submitWithDemoAccount(name, score) {
    const server = rpc();
    const keypair = Sdk.Keypair.fromSecret(CFG.DEMO_SECRET_KEY);
    let account;
    try {
      account = await server.getAccount(keypair.publicKey());
    } catch (e) {
      throw new Error("Demo account is not funded on testnet yet. Fund it once via Friendbot (see config.js), then retry.");
    }
    const tx = buildSubmitTx(account, keypair.publicKey(), name, score);
    const prepared = await server.prepareTransaction(tx);
    prepared.sign(keypair);
    const hash = await sendAndWait(server, prepared);
    return { mode: "demo-account", hash, player: keypair.publicKey() };
  }

  // Returns { ok, mode: 'freighter'|'demo-account'|'simulated', hash?, player, warning? }
  async function submitScore(name, score) {
    name = String(name || "Anonymous").slice(0, 24);
    score = Math.max(0, Math.floor(score));

    if (isConfigured() && Sdk) {
      try {
        const res = walletAddress
          ? await submitWithFreighter(name, score)
          : await submitWithDemoAccount(name, score);
        saveLocalScore({ name, score, player: res.player, at: Date.now(), onChain: true });
        return { ok: true, ...res };
      } catch (e) {
        // Honest fallback: record locally, label it simulated, keep the error visible.
        saveLocalScore({ name, score, player: walletAddress || CFG.DEMO_PUBLIC_KEY, at: Date.now(), onChain: false });
        return { ok: false, mode: "simulated", player: walletAddress || CFG.DEMO_PUBLIC_KEY,
                 warning: String(e && e.message || e) };
      }
    }

    // Contract not configured yet: simulate the round-trip so the UX is complete.
    await new Promise((r) => setTimeout(r, 900));
    saveLocalScore({ name, score, player: walletAddress || CFG.DEMO_PUBLIC_KEY, at: Date.now(), onChain: false });
    return { ok: false, mode: "simulated", player: walletAddress || CFG.DEMO_PUBLIC_KEY,
             warning: "Contract ID not set in config.js yet — this submission was simulated locally." };
  }

  window.OrbitChain = {
    isConfigured, connectWallet, freighterAvailable, getLeaderboard, submitScore,
    localScores, getWalletAddress: () => walletAddress,
    config: CFG,
  };
})();
