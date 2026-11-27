import Database from "better-sqlite3";

const SATOSHIS_PER_BI3 = 100_000_000;
const MAX_HISTORY_PAGE_SIZE = 100;
const TXID_PATTERN = /^[a-f0-9]{64}$/iu;

export type ExplorerIndexDatabase = Database.Database;

export type RawBlock = {
  hash: string;
  height: number;
  time: number;
  size: number;
  difficulty: number;
  previousblockhash?: string;
  tx: unknown[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toSatoshis(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("invalid-amount");
  }
  const satoshis = Math.round(value * SATOSHIS_PER_BI3);
  if (!Number.isSafeInteger(satoshis) || Math.abs(value * SATOSHIS_PER_BI3 - satoshis) > 0.0001) {
    throw new Error("invalid-amount");
  }
  return satoshis;
}

function outputAddress(output: Record<string, unknown>): string | null {
  if (!isRecord(output.scriptPubKey)) return null;
  const script = output.scriptPubKey;
  if (typeof script.address === "string") return script.address;
  if (Array.isArray(script.addresses) && script.addresses.length === 1 && typeof script.addresses[0] === "string") {
    return script.addresses[0];
  }
  return null;
}

export function openExplorerIndex(path: string, readonly = false): ExplorerIndexDatabase {
  const db = new Database(path, { readonly, fileMustExist: readonly, timeout: 5_000 });
  db.pragma("foreign_keys = ON");
  if (!readonly) {
    db.pragma("journal_mode = WAL");
    db.exec(`
      CREATE TABLE IF NOT EXISTS blocks (
        height INTEGER PRIMARY KEY,
        hash TEXT NOT NULL UNIQUE,
        previous_hash TEXT,
        timestamp INTEGER NOT NULL,
        size_bytes INTEGER NOT NULL,
        difficulty REAL NOT NULL,
        coinbase_reward_sats INTEGER NOT NULL,
        transaction_count INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS transactions (
        txid TEXT PRIMARY KEY,
        block_height INTEGER NOT NULL REFERENCES blocks(height) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        raw_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS transactions_by_height ON transactions(block_height, position);
      CREATE TABLE IF NOT EXISTS outputs (
        txid TEXT NOT NULL REFERENCES transactions(txid) ON DELETE CASCADE,
        vout INTEGER NOT NULL,
        address TEXT,
        value_sats INTEGER NOT NULL,
        spent_by_txid TEXT,
        spent_height INTEGER,
        PRIMARY KEY(txid, vout)
      );
      CREATE INDEX IF NOT EXISTS outputs_by_address ON outputs(address, spent_by_txid);
      CREATE TABLE IF NOT EXISTS address_activity (
        address TEXT NOT NULL,
        txid TEXT NOT NULL REFERENCES transactions(txid) ON DELETE CASCADE,
        block_height INTEGER NOT NULL REFERENCES blocks(height) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        io_index INTEGER NOT NULL,
        direction TEXT NOT NULL CHECK(direction IN ('received', 'sent')),
        value_sats INTEGER NOT NULL,
        PRIMARY KEY(address, txid, direction, io_index)
      );
      CREATE INDEX IF NOT EXISTS address_activity_history
        ON address_activity(address, block_height DESC, position DESC);
      CREATE TABLE IF NOT EXISTS explorer_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mempool_transactions (
        txid TEXT PRIMARY KEY,
        time INTEGER NOT NULL,
        vsize INTEGER NOT NULL,
        fee_sats INTEGER
      );
    `);
  }
  return db;
}

function setMeta(db: ExplorerIndexDatabase, key: string, value: unknown): void {
  db.prepare(`
    INSERT INTO explorer_meta(key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, JSON.stringify(value));
}

export function setExplorerMeta(db: ExplorerIndexDatabase, key: string, value: unknown): void {
  setMeta(db, key, value);
}

export function getExplorerMeta<T>(db: ExplorerIndexDatabase, key: string): T | null {
  const row = db.prepare("SELECT value FROM explorer_meta WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? JSON.parse(row.value) as T : null;
}

export function getIndexedTip(db: ExplorerIndexDatabase): { height: number; hash: string } | null {
  const row = db.prepare("SELECT height, hash FROM blocks ORDER BY height DESC LIMIT 1").get() as
    | { height: number; hash: string }
    | undefined;
  return row ?? null;
}

export function getIndexedBlockHash(db: ExplorerIndexDatabase, height: number): string | null {
  const row = db.prepare("SELECT hash FROM blocks WHERE height = ?").get(height) as { hash: string } | undefined;
  return row?.hash ?? null;
}

export function rollbackExplorerIndex(db: ExplorerIndexDatabase, fromHeight: number): void {
  const rollback = db.transaction(() => {
    db.prepare("UPDATE outputs SET spent_by_txid = NULL, spent_height = NULL WHERE spent_height >= ?").run(fromHeight);
    db.prepare("DELETE FROM blocks WHERE height >= ?").run(fromHeight);
    setMeta(db, "indexedHeight", Math.max(-1, fromHeight - 1));
  });
  rollback();
}

export function indexExplorerBlock(db: ExplorerIndexDatabase, value: unknown): void {
  if (
    !isRecord(value) ||
    typeof value.hash !== "string" ||
    !TXID_PATTERN.test(value.hash) ||
    !Number.isSafeInteger(value.height) ||
    (value.height as number) < 0 ||
    !Number.isSafeInteger(value.time) ||
    !Number.isSafeInteger(value.size) ||
    typeof value.difficulty !== "number" ||
    !Number.isFinite(value.difficulty) ||
    value.difficulty <= 0 ||
    !Array.isArray(value.tx)
  ) throw new Error("invalid-block");

  const txs = value.tx;
  let coinbaseReward = 0;
  const isCoinbase = (tx: unknown) =>
    isRecord(tx) && Array.isArray(tx.vin) &&
    tx.vin.some((input) => isRecord(input) && typeof input.coinbase === "string");
  const coinbaseTx = txs[0];
  if (
    !isRecord(coinbaseTx) ||
    !Array.isArray(coinbaseTx.vin) ||
    coinbaseTx.vin.length !== 1 ||
    !isCoinbase(coinbaseTx) ||
    !Array.isArray(coinbaseTx.vout) ||
    coinbaseTx.vout.length === 0 ||
    txs.slice(1).some(isCoinbase)
  ) throw new Error("invalid-coinbase");
  for (const output of coinbaseTx.vout) {
    if (!isRecord(output)) throw new Error("invalid-output");
    coinbaseReward += toSatoshis(output.value);
  }

  const insertBlock = db.prepare(`
    INSERT INTO blocks(height, hash, previous_hash, timestamp, size_bytes, difficulty, coinbase_reward_sats, transaction_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTransaction = db.prepare(`
    INSERT INTO transactions(txid, block_height, position, raw_json) VALUES (?, ?, ?, ?)
  `);
  const findOutput = db.prepare("SELECT address, value_sats, spent_by_txid FROM outputs WHERE txid = ? AND vout = ?");
  const spendOutput = db.prepare("UPDATE outputs SET spent_by_txid = ?, spent_height = ? WHERE txid = ? AND vout = ?");
  const insertOutput = db.prepare(`
    INSERT INTO outputs(txid, vout, address, value_sats) VALUES (?, ?, ?, ?)
  `);
  const insertActivity = db.prepare(`
    INSERT INTO address_activity(address, txid, block_height, position, io_index, direction, value_sats)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const addBlock = db.transaction(() => {
    insertBlock.run(
      value.height,
      value.hash,
      typeof value.previousblockhash === "string" ? value.previousblockhash : null,
      value.time,
      value.size,
      value.difficulty,
      coinbaseReward,
      txs.length,
    );

    txs.forEach((tx, position) => {
      if (!isRecord(tx) || typeof tx.txid !== "string" || !TXID_PATTERN.test(tx.txid) ||
        !Array.isArray(tx.vin) || !Array.isArray(tx.vout)) throw new Error("invalid-transaction");
      insertTransaction.run(tx.txid, value.height, position, JSON.stringify(tx));

      tx.vin.forEach((input, ioIndex) => {
        if (!isRecord(input)) throw new Error("invalid-input");
        if (typeof input.coinbase === "string") return;
        if (
          typeof input.txid !== "string" ||
          !TXID_PATTERN.test(input.txid) ||
          !Number.isSafeInteger(input.vout) ||
          (input.vout as number) < 0
        ) throw new Error("invalid-input");
        const previous = findOutput.get(input.txid, input.vout) as
          | { address: string | null; value_sats: number; spent_by_txid: string | null }
          | undefined;
        if (!previous) return;
        if (previous.spent_by_txid) throw new Error("double-spent-index-output");
        spendOutput.run(tx.txid, value.height, input.txid, input.vout);
        if (previous.address) {
          insertActivity.run(previous.address, tx.txid, value.height, position, ioIndex, "sent", previous.value_sats);
        }
      });

      tx.vout.forEach((output, ioIndex) => {
        if (!isRecord(output) || !Number.isSafeInteger(output.n) || (output.n as number) < 0) {
          throw new Error("invalid-output");
        }
        const valueSats = toSatoshis(output.value);
        const address = outputAddress(output);
        insertOutput.run(tx.txid, output.n, address, valueSats);
        if (address) insertActivity.run(address, tx.txid, value.height, position, ioIndex, "received", valueSats);
      });
    });
    setMeta(db, "indexedHeight", value.height);
    setMeta(db, "indexedHash", value.hash);
  });
  addBlock();
}

export function refreshExplorerMempool(db: ExplorerIndexDatabase, info: unknown, entries: unknown): void {
  if (!isRecord(info) || !Number.isSafeInteger(info.size) || (info.size as number) < 0 || !isRecord(entries)) {
    throw new Error("invalid-mempool");
  }
  const rows = Object.entries(entries)
    .filter(([txid, entry]) => TXID_PATTERN.test(txid) && isRecord(entry) &&
      Number.isSafeInteger(entry.time) && Number.isSafeInteger(entry.vsize) &&
      (entry.vsize as number) >= 0)
    .map(([txid, entry]) => ({
      txid,
      time: (entry as Record<string, number>).time,
      vsize: (entry as Record<string, number>).vsize,
      feeSats: isRecord((entry as Record<string, unknown>).fees) &&
        typeof ((entry as Record<string, unknown>).fees as Record<string, unknown>).base === "number"
        ? toSatoshis(((entry as Record<string, unknown>).fees as Record<string, unknown>).base)
        : null,
    }))
    .sort((a, b) => b.time - a.time)
    .slice(0, 100);
  const update = db.transaction(() => {
    db.exec("DELETE FROM mempool_transactions");
    const insert = db.prepare("INSERT INTO mempool_transactions(txid, time, vsize, fee_sats) VALUES (?, ?, ?, ?)");
    for (const row of rows) insert.run(row.txid, row.time, row.vsize, row.feeSats);
    setMeta(db, "mempoolSize", info.size);
    setMeta(db, "mempoolUpdatedAt", Date.now());
  });
  update();
}

export function queryIndexedAddress(db: ExplorerIndexDatabase, address: string, limit = 50, offset = 0) {
  const boundedLimit = Math.min(Math.max(1, Math.floor(limit)), MAX_HISTORY_PAGE_SIZE);
  const boundedOffset = Math.min(Math.max(0, Math.floor(offset)), 1_000_000);
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN direction = 'received' THEN value_sats ELSE 0 END), 0) AS total_received_sats,
      COALESCE(SUM(CASE WHEN direction = 'sent' THEN value_sats ELSE 0 END), 0) AS total_sent_sats,
      COUNT(DISTINCT txid) AS transaction_count
    FROM address_activity WHERE address = ?
  `).get(address) as { total_received_sats: number; total_sent_sats: number; transaction_count: number };
  const balance = db.prepare(`
    SELECT COALESCE(SUM(value_sats), 0) AS balance_sats
    FROM outputs WHERE address = ? AND spent_by_txid IS NULL
  `).get(address) as { balance_sats: number };
  const history = db.prepare(`
    SELECT txid, block_height,
      SUM(CASE WHEN direction = 'received' THEN value_sats ELSE 0 END) AS received_sats,
      SUM(CASE WHEN direction = 'sent' THEN value_sats ELSE 0 END) AS sent_sats,
      MAX(position) AS position
    FROM address_activity WHERE address = ?
    GROUP BY txid, block_height
    ORDER BY block_height DESC, position DESC
    LIMIT ? OFFSET ?
  `).all(address, boundedLimit, boundedOffset);
  return {
    address,
    ...totals,
    ...balance,
    history,
    hasMore: totals.transaction_count > boundedOffset + history.length,
    offset: boundedOffset,
  };
}

export function queryIndexedTransaction(db: ExplorerIndexDatabase, txid: string) {
  const row = db.prepare(`
    SELECT tx.txid, tx.block_height, tx.position, tx.raw_json, block.timestamp
    FROM transactions tx JOIN blocks block ON block.height = tx.block_height
    WHERE tx.txid = ?
  `).get(txid) as {
    txid: string;
    block_height: number;
    position: number;
    raw_json: string;
    timestamp: number;
  } | undefined;
  if (!row) return null;
  const tip = getIndexedTip(db);
  const raw = JSON.parse(row.raw_json) as { vin?: unknown[]; vout?: unknown[] };
  const previousOutput = db.prepare(`
    SELECT address, value_sats FROM outputs WHERE txid = ? AND vout = ?
  `);
  const inputs = (raw.vin ?? []).map((input) => {
    if (!isRecord(input) || typeof input.txid !== "string" || !Number.isSafeInteger(input.vout)) {
      return { input, previousOutput: null };
    }
    return {
      input,
      previousOutput: previousOutput.get(input.txid, input.vout) ?? null,
    };
  });
  const outputs = (raw.vout ?? []).map((output) => {
    if (!isRecord(output)) return { output, valueSats: null, address: null };
    return {
      output,
      valueSats: toSatoshis(output.value),
      address: outputAddress(output),
    };
  });
  return {
    txid: row.txid,
    height: row.block_height,
    position: row.position,
    timestamp: row.timestamp,
    confirmations: tip ? Math.max(0, tip.height - row.block_height + 1) : 0,
    transaction: raw,
    inputs,
    outputs,
  };
}

export function queryIndexedBlock(
  db: ExplorerIndexDatabase,
  query: { height?: number; hash?: string },
) {
  const row = query.height !== undefined
    ? db.prepare("SELECT * FROM blocks WHERE height = ?").get(query.height)
    : db.prepare("SELECT * FROM blocks WHERE hash = ?").get(query.hash);
  if (!row) return null;
  const block = row as {
    height: number;
    hash: string;
    previous_hash: string | null;
    timestamp: number;
    size_bytes: number;
    difficulty: number;
    coinbase_reward_sats: number;
    transaction_count: number;
  };
  const transactions = db.prepare(`
    SELECT txid, position, raw_json FROM transactions
    WHERE block_height = ? ORDER BY position LIMIT 500
  `).all(block.height) as Array<{ txid: string; position: number; raw_json: string }>;
  return {
    height: block.height,
    hash: block.hash,
    previousHash: block.previous_hash,
    timestamp: block.timestamp,
    sizeBytes: block.size_bytes,
    difficulty: block.difficulty,
    coinbaseRewardSats: block.coinbase_reward_sats,
    transactionCount: block.transaction_count,
    transactionsTruncated: block.transaction_count > transactions.length,
    transactions: transactions.map((tx) => {
      const raw = JSON.parse(tx.raw_json) as { vin?: unknown[] };
      return {
        txid: tx.txid,
        position: tx.position,
        isCoinbase: Array.isArray(raw.vin) && raw.vin.some(
          (input) => isRecord(input) && typeof input.coinbase === "string",
        ),
      };
    }),
  };
}

export function queryIndexedBlocks(db: ExplorerIndexDatabase, beforeHeight?: number, limit = 20) {
  const boundedLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
  const rows = beforeHeight === undefined
    ? db.prepare("SELECT * FROM blocks ORDER BY height DESC LIMIT ?").all(boundedLimit)
    : db.prepare("SELECT * FROM blocks WHERE height < ? ORDER BY height DESC LIMIT ?").all(beforeHeight, boundedLimit);
  return (rows as Array<{
    height: number;
    hash: string;
    previous_hash: string | null;
    timestamp: number;
    size_bytes: number;
    difficulty: number;
    coinbase_reward_sats: number;
    transaction_count: number;
  }>).map((block) => ({
    height: block.height,
    hash: block.hash,
    previousHash: block.previous_hash,
    timestamp: block.timestamp,
    sizeBytes: block.size_bytes,
    difficulty: block.difficulty,
    coinbaseRewardSats: block.coinbase_reward_sats,
    transactionCount: block.transaction_count,
  }));
}

export function queryExplorerIndexStatus(db: ExplorerIndexDatabase) {
  const sync = getExplorerMeta<{
    chain: string;
    chainHeight: number;
    indexedHeight: number;
    bestBlockHash: string;
    initialBlockDownload: boolean;
    peerCount: number | null;
    updatedAt: number;
    networkHashps?: number | null;
  }>(db, "sync");
  if (!sync) return null;
  return { ...sync, tip: getIndexedTip(db), mempoolSize: getExplorerMeta<number>(db, "mempoolSize") ?? 0 };
}

export function queryExplorerStats(db: ExplorerIndexDatabase, days = 30) {
  const boundedDays = Math.min(Math.max(1, Math.floor(days)), 365);
  return db.prepare(`
    SELECT
      date(timestamp, 'unixepoch') AS day,
      COUNT(*) AS blocks,
      SUM(transaction_count) AS transactions,
      AVG(difficulty) AS average_difficulty,
      SUM(coinbase_reward_sats) AS coinbase_reward_sats
    FROM blocks
    WHERE timestamp >= unixepoch('now', ?)
    GROUP BY day
    ORDER BY day
  `).all(`-${boundedDays} days`);
}

export function queryMiningRewards(db: ExplorerIndexDatabase, days = 30) {
  const boundedDays = Math.min(Math.max(1, Math.floor(days)), 365);
  return db.prepare(`
    SELECT output.address, SUM(output.value_sats) AS reward_sats,
      COUNT(DISTINCT tx.block_height) AS blocks_mined
    FROM transactions tx
    JOIN blocks block ON block.height = tx.block_height
    JOIN outputs output ON output.txid = tx.txid
    WHERE tx.position = 0 AND tx.block_height > 0
      AND output.address IS NOT NULL
      AND block.timestamp >= unixepoch('now', ?)
    GROUP BY output.address
    ORDER BY reward_sats DESC
    LIMIT 100
  `).all(`-${boundedDays} days`);
}

export function queryExplorerMempool(db: ExplorerIndexDatabase) {
  return {
    size: getExplorerMeta<number>(db, "mempoolSize") ?? 0,
    updatedAt: getExplorerMeta<number>(db, "mempoolUpdatedAt"),
    transactions: db.prepare(`
      SELECT txid, time, vsize, fee_sats
      FROM mempool_transactions ORDER BY time DESC LIMIT 100
    `).all(),
  };
}
