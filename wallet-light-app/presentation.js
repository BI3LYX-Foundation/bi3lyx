export function formatSats(value) {
  if (value === null || value === undefined) return "—";
  const sats = BigInt(value);
  const negative = sats < 0n;
  const absolute = negative ? -sats : sats;
  const whole = absolute / 100_000_000n;
  const fraction = (absolute % 100_000_000n).toString().padStart(8, "0").replace(/0+$/u, "");
  return `${negative ? "−" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

export function transactionDirection(value) {
  const sats = BigInt(value);
  if (sats > 0n) return "incoming";
  if (sats < 0n) return "outgoing";
  return "neutral";
}

export function transactionDirectionLabel(direction) {
  if (direction === "incoming") return "Réception";
  if (direction === "outgoing") return "Envoi";
  return "Transaction";
}

export function syncLabel(summary) {
  if (summary.error || summary.syncState === "error") return "Connexion indisponible";
  if (summary.syncState === "synchronizing") return "Synchronisation en cours";
  if (summary.syncState === "disconnected") return "Déconnecté";
  if (summary.syncState === "awaiting-checkpoint" || summary.balanceSats === null) {
    return "Solde en cours de vérification";
  }
  if (summary.syncState === "synchronized") return "Synchronisé";
  return "Déconnecté";
}

export function confirmedBalanceLabel(summary) {
  if (summary.balanceSats === null) {
    return summary.syncState === "synchronizing"
      ? "Solde en cours de vérification"
      : "Solde non vérifié";
  }
  return `${formatSats(summary.balanceSats)} BI3`;
}

export function transactionStatus(summary, transaction, confirmed = false) {
  if (confirmed) {
    if (summary.balanceSats === null || !Number.isSafeInteger(summary.headerHeight) ||
        !Number.isSafeInteger(transaction.height)) {
      return "Confirmation en cours de vérification";
    }
    const confirmations = Math.max(0, summary.headerHeight - transaction.height + 1);
    return `Confirmée · ${confirmations} confirmation${confirmations === 1 ? "" : "s"}`;
  }
  if (transaction.state === "signed-not-relayed") return "En attente de diffusion";
  if (transaction.state === "sent-unconfirmed") return "En attente de confirmation";
  return "En attente";
}
