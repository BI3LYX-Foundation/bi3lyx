import assert from "node:assert/strict";
import { test } from "node:test";
import {
  confirmedBalanceLabel,
  formatSats,
  syncLabel,
  transactionDirection,
  transactionDirectionLabel,
  transactionStatus,
} from "../presentation.js";

test("never presents an unverified wallet balance as confirmed", () => {
  const summary = { balanceSats: null, syncState: "awaiting-checkpoint" };
  assert.equal(confirmedBalanceLabel(summary), "Solde non vérifié");
  assert.equal(syncLabel(summary), "Solde en cours de vérification");
});

test("maps connection and synchronization states to clear labels", () => {
  assert.equal(syncLabel({ syncState: "error", error: "peer failed" }), "Connexion indisponible");
  assert.equal(syncLabel({ syncState: "synchronizing", balanceSats: null }), "Synchronisation en cours");
  assert.equal(syncLabel({ syncState: "synchronized", balanceSats: "1" }), "Synchronisé");
  assert.equal(syncLabel({ syncState: "disconnected", balanceSats: null }), "Déconnecté");
});

test("formats satoshis and reports only observed confirmation counts", () => {
  assert.equal(formatSats("123456789"), "1.23456789");
  assert.equal(formatSats("-125000000"), "−1.25");
  assert.equal(transactionStatus(
    { balanceSats: "1", headerHeight: 8 },
    { height: 6 },
    true,
  ), "Confirmée · 3 confirmations");
  assert.equal(transactionStatus(
    { balanceSats: null, headerHeight: 8 },
    { height: 6 },
    true,
  ), "Confirmation en cours de vérification");
});

test("labels transaction direction from the wallet's actual signed net amount", () => {
  assert.equal(transactionDirection("100"), "incoming");
  assert.equal(transactionDirection("-100"), "outgoing");
  assert.equal(transactionDirection("0"), "neutral");
  assert.equal(transactionDirectionLabel("incoming"), "Réception");
  assert.equal(transactionDirectionLabel("outgoing"), "Envoi");
  assert.equal(transactionDirectionLabel("neutral"), "Transaction");
});
