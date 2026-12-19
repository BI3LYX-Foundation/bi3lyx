import { createHash } from "node:crypto";

const UINT256_LIMIT = 1n << 256n;
const MAX_HEADERS_PER_RESPONSE = 2000;
const NETWORKS = Object.freeze({
  main: Object.freeze({
    genesisHash: "000000012db612919be93d12c148f4a14bd14b0d08163ab3e55b07cc4a6bfeb8",
    genesisMerkleRoot: "96eafe59f7aea012e8ae203b905487eadddaad85b8eb304d41050058cfe886f2",
    genesisTime: 1794250150,
    genesisBits: 0x1d04d37a,
    genesisNonce: 249637893,
    powLimit: BigInt("0x00000004d37a0000000000000000000000000000000000000000000000000000"),
    powLimitBits: 0x1d04d37a,
    minBlockVersion: 4,
    asertHalfLife: 172800,
    asertAnchorHeight: 21,
    // ASERT re-anchor (BI3LYX Core 1.2.0, core/doc/asert-reanchor.md): above block 1500,
    // ASERT restarts from block 1500 with a 12-hour half-life. Blocks up to 1500 keep the rules above.
    asertReanchorHeight: 1500,
    asertReanchorHalfLife: 43200,
    targetSpacing: 600,
    noRetargeting: false,
  }),
  regtest: Object.freeze({
    genesisHash: "0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206",
    genesisMerkleRoot: "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
    genesisTime: 1296688602,
    genesisBits: 0x207fffff,
    genesisNonce: 2,
    powLimit: BigInt("0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"),
    powLimitBits: 0x207fffff,
    minBlockVersion: 0,
    asertHalfLife: 0,
    asertAnchorHeight: 0,
    asertReanchorHeight: 0,
    asertReanchorHalfLife: 0,
    targetSpacing: 600,
    noRetargeting: true,
  }),
});

function hash256(data) {
  return createHash("sha256").update(createHash("sha256").update(data).digest()).digest();
}

function displayHash(bytes) {
  return Buffer.from(bytes).reverse().toString("hex");
}

function hexToBigInt(hex) {
  return BigInt(`0x${hex}`);
}

function compactToTarget(bits) {
  const exponent = bits >>> 24;
  const mantissa = bits & 0x007fffff;
  const negative = mantissa !== 0 && (bits & 0x00800000) !== 0;
  const overflow = mantissa !== 0 &&
    (exponent > 34 || (mantissa > 0xff && exponent > 33) || (mantissa > 0xffff && exponent > 32));
  if (negative || overflow || mantissa === 0) throw new Error("Block header has an invalid compact proof-of-work target");
  return exponent <= 3
    ? BigInt(mantissa) >> BigInt(8 * (3 - exponent))
    : BigInt(mantissa) << BigInt(8 * (exponent - 3));
}

function targetToCompact(target) {
  let exponent = Math.ceil(target.toString(2).length / 8);
  let mantissa = exponent <= 3
    ? Number(target << BigInt(8 * (3 - exponent)))
    : Number(target >> BigInt(8 * (exponent - 3)));
  if ((mantissa & 0x00800000) !== 0) {
    mantissa >>>= 8;
    exponent++;
  }
  return ((exponent << 24) | (mantissa & 0x007fffff)) >>> 0;
}

export function calculateASERTBits({
  height,
  time,
  anchorBits,
  anchorParentTime,
  powLimit,
  halfLife,
  anchorHeight,
  targetSpacing,
}) {
  if (typeof powLimit !== "bigint" || powLimit <= 0n ||
      !Number.isSafeInteger(halfLife) || halfLife <= 0 ||
      !Number.isSafeInteger(anchorHeight) || anchorHeight <= 0 ||
      !Number.isSafeInteger(targetSpacing) || targetSpacing <= 0 ||
      !Number.isSafeInteger(height) || height < anchorHeight ||
      !Number.isInteger(time) || time < 0 || time > 0xffffffff ||
      !Number.isInteger(anchorParentTime) || anchorParentTime < 0 || anchorParentTime > 0xffffffff ||
      !Number.isInteger(anchorBits) || anchorBits < 0 || anchorBits > 0xffffffff) {
    throw new RangeError("ASERT inputs are outside their valid ranges");
  }

  const anchorTarget = compactToTarget(anchorBits);
  if (anchorTarget > powLimit) throw new Error("ASERT anchor target exceeds its proof-of-work limit");
  const timeDiff = BigInt(time) - BigInt(anchorParentTime);
  const heightDiff = BigInt(height - anchorHeight);
  const maxScheduleError = ((1n << 63n) - 1n) / 65536n;
  const maxBlocksTime = maxScheduleError - 0xffffffffn;
  const maxBlockCount = maxBlocksTime / BigInt(targetSpacing);
  if (maxBlockCount <= 0n || heightDiff >= maxBlockCount) {
    throw new RangeError("ASERT height is outside the consensus calculation range");
  }
  const scheduleError = timeDiff - BigInt(targetSpacing) * (heightDiff + 1n);
  const exponent = (scheduleError * 65536n) / BigInt(halfLife);
  let shifts = exponent >> 16n;
  const fraction = exponent & 0xffffn;
  const factor = 65536n + ((
    195766423245049n * fraction +
    971821376n * fraction * fraction +
    5127n * fraction * fraction * fraction +
    (1n << 47n)
  ) >> 48n);
  let nextTarget = anchorTarget * factor;

  shifts -= 16n;
  if (shifts <= -256n) {
    nextTarget = 1n;
  } else if (shifts < 0n) {
    nextTarget >>= -shifts;
  } else if (shifts >= 256n || (nextTarget << shifts) >= UINT256_LIMIT) {
    nextTarget = powLimit;
  } else {
    nextTarget <<= shifts;
  }
  if (nextTarget === 0n) nextTarget = 1n;
  if (nextTarget > powLimit) nextTarget = powLimit;
  return targetToCompact(nextTarget);
}

export function calculateBI3ASERTBits({ height, time, anchorBits, anchorParentTime, network = "main" }) {
  const params = NETWORKS[network];
  if (!params || params.asertHalfLife <= 0) throw new RangeError("ASERT is only configured for BI3LYX Mainnet");
  // Above the re-anchor height, anchorBits and anchorParentTime must come from the re-anchor block.
  const reanchored = params.asertReanchorHeight > params.asertAnchorHeight && height > params.asertReanchorHeight;
  return calculateASERTBits({
    height,
    time,
    anchorBits,
    anchorParentTime,
    powLimit: params.powLimit,
    halfLife: reanchored ? params.asertReanchorHalfLife : params.asertHalfLife,
    anchorHeight: reanchored ? params.asertReanchorHeight : params.asertAnchorHeight,
    targetSpacing: params.targetSpacing,
  });
}

function makeGenesisHeader(params) {
  const header = Buffer.alloc(80);
  header.writeInt32LE(1, 0);
  Buffer.from(params.genesisMerkleRoot, "hex").reverse().copy(header, 36);
  header.writeUInt32LE(params.genesisTime, 68);
  header.writeUInt32LE(params.genesisBits, 72);
  header.writeUInt32LE(params.genesisNonce, 76);
  return header;
}

function parseHeader(rawHeader) {
  const header = Buffer.from(rawHeader);
  if (header.length !== 80) throw new Error("A block header must be exactly 80 bytes");
  return {
    raw: header,
    version: header.readInt32LE(0),
    previousHash: displayHash(header.subarray(4, 36)),
    merkleRoot: displayHash(header.subarray(36, 68)),
    time: header.readUInt32LE(68),
    bits: header.readUInt32LE(72),
    hash: displayHash(hash256(header)),
  };
}

function medianTimePast(headers) {
  const times = headers.map(({ time }) => time).sort((a, b) => a - b);
  return times[Math.floor(times.length / 2)];
}

export class BI3HeaderChain {
  #network;
  #params;
  #headers;
  #nodesByHash = new Map();
  #bestTip;

  constructor(network = "main") {
    this.#network = network;
    this.#params = NETWORKS[network];
    if (!this.#params) throw new RangeError("Unsupported BI3LYX header-chain network");
    const genesis = parseHeader(makeGenesisHeader(this.#params));
    if (genesis.hash !== this.#params.genesisHash) {
      throw new Error("Configured BI3LYX genesis header does not match the compiled network parameters");
    }
    const target = compactToTarget(genesis.bits);
    if (target > this.#params.powLimit ||
        hexToBigInt(genesis.hash) > target) {
      throw new Error("Configured BI3LYX genesis header fails proof-of-work validation");
    }
    const genesisNode = Object.freeze({
      ...genesis,
      height: 0,
      target,
      chainWork: UINT256_LIMIT / (target + 1n),
      parent: null,
    });
    this.#headers = [genesisNode];
    this.#bestTip = genesisNode;
    this.#nodesByHash.set(genesisNode.hash, genesisNode);
  }

  get height() {
    return this.#headers.length - 1;
  }

  get tipHash() {
    return this.#headers.at(-1).hash;
  }

  get chainWork() {
    return this.#headers.at(-1).chainWork;
  }

  exportHeaders() {
    return Object.freeze([...this.#nodesByHash.values()]
      .filter((node) => node.height > 0)
      .sort((left, right) => left.height - right.height)
      .map((node) => node.raw.toString("hex")));
  }

  static fromHeaders(network, headers, options = {}) {
    if (!Array.isArray(headers) || headers.length > 10_000_000) {
      throw new RangeError("Persisted header list is invalid or exceeds the import limit");
    }
    const chain = new BI3HeaderChain(network);
    for (let offset = 0; offset < headers.length; offset += MAX_HEADERS_PER_RESPONSE) {
      chain.addHeaders(headers.slice(offset, offset + MAX_HEADERS_PER_RESPONSE), options);
    }
    return chain;
  }

  getHash(height) {
    if (!Number.isInteger(height) || height < 0 || height >= this.#headers.length) {
      throw new RangeError("Requested header height is not in this chain");
    }
    return this.#headers[height].hash;
  }

  getHeaderBytes(height) {
    if (!Number.isInteger(height) || height < 0 || height >= this.#headers.length) {
      throw new RangeError("Requested header height is not in this chain");
    }
    return Buffer.from(this.#headers[height].raw);
  }

  getBlockLocator() {
    const locator = [];
    let height = this.height;
    let step = 1;
    while (height > 0) {
      locator.push(this.#headers[height].hash);
      if (locator.length > 10) step *= 2;
      height = Math.max(0, height - step);
    }
    if (locator.at(-1) !== this.#headers[0].hash) {
      locator.push(this.#headers[0].hash);
    }
    return Object.freeze(locator);
  }

  addHeaders(headerBytes, { now = Math.floor(Date.now() / 1000), maxFutureSeconds = 7200 } = {}) {
    if (!Array.isArray(headerBytes) || headerBytes.length > MAX_HEADERS_PER_RESPONSE) {
      throw new RangeError("A headers batch must contain at most 2000 entries");
    }
    if (!Number.isInteger(now) || !Number.isInteger(maxFutureSeconds) || maxFutureSeconds < 0) {
      throw new RangeError("Header time bounds are invalid");
    }

    const pending = new Map();
    const candidates = [];
    const knownNode = (hash) => pending.get(hash) ?? this.#nodesByHash.get(hash);
    const ancestorAt = (node, height) => {
      while (node && node.height > height) node = node.parent;
      if (!node || node.height !== height) throw new Error("Header branch is missing an expected ancestor");
      return node;
    };
    for (const rawHeader of headerBytes) {
      const current = parseHeader(typeof rawHeader === "string" ? Buffer.from(rawHeader, "hex") : rawHeader);
      const existing = knownNode(current.hash);
      if (existing) {
        if (!existing.raw.equals(current.raw)) throw new Error("Duplicate block hash has conflicting header bytes");
        continue;
      }
      const previous = knownNode(current.previousHash);
      if (!previous) throw new Error(`Block header ${current.hash} has an unknown parent`);
      const height = previous.height + 1;
      const previousTimes = [];
      for (let cursor = previous; cursor && previousTimes.length < 11; cursor = cursor.parent) {
        previousTimes.push(cursor.time);
      }
      if (current.time <= medianTimePast(
        previousTimes,
      )) {
        throw new Error(`Block header ${height} violates median-time-past`);
      }
      if (current.time > now + maxFutureSeconds) throw new Error(`Block header ${height} is too far in the future`);
      if (height >= 1 && current.version < this.#params.minBlockVersion) {
        throw new Error(`Block header ${height} uses a disallowed block version`);
      }

      let expectedBits;
      if (this.#params.asertHalfLife > 0) {
        const anchorHeight = this.#params.asertAnchorHeight;
        if (height < anchorHeight) {
          expectedBits = this.#params.powLimitBits;
        } else if (height === anchorHeight) {
          expectedBits = previous.bits;
        } else if (this.#params.asertReanchorHeight > anchorHeight && height > this.#params.asertReanchorHeight) {
          const reanchorHeight = this.#params.asertReanchorHeight;
          const reanchor = ancestorAt(previous, reanchorHeight);
          const reanchorParent = ancestorAt(previous, reanchorHeight - 1);
          expectedBits = calculateBI3ASERTBits({
            height,
            time: current.time,
            anchorBits: reanchor.bits,
            anchorParentTime: reanchorParent.time,
          });
        } else {
          const anchor = ancestorAt(previous, anchorHeight);
          const anchorParent = ancestorAt(previous, anchorHeight - 1);
          expectedBits = calculateBI3ASERTBits({
            height,
            time: current.time,
            anchorBits: anchor.bits,
            anchorParentTime: anchorParent.time,
          });
        }
      } else {
        expectedBits = this.#params.noRetargeting ? previous.bits : this.#params.powLimitBits;
      }
      if (current.bits !== expectedBits) {
        throw new Error(`Block header ${height} has unexpected difficulty bits`);
      }
      const target = compactToTarget(current.bits);
      if (target > this.#params.powLimit || hexToBigInt(current.hash) > target) {
        throw new Error(`Block header ${height} does not satisfy proof of work`);
      }
      const node = Object.freeze({
        ...current,
        height,
        target,
        chainWork: previous.chainWork + UINT256_LIMIT / (target + 1n),
        parent: previous,
      });
      pending.set(node.hash, node);
      candidates.push(node);
    }

    for (const node of candidates) this.#nodesByHash.set(node.hash, node);
    const previousTip = this.#bestTip;
    for (const node of candidates) {
      if (node.chainWork > this.#bestTip.chainWork) this.#bestTip = node;
    }

    let reorganization = null;
    if (this.#bestTip !== previousTip) {
      let oldCursor = previousTip;
      let newCursor = this.#bestTip;
      const disconnected = [];
      const connected = [];
      while (oldCursor.height > newCursor.height) {
        disconnected.push(oldCursor.hash);
        oldCursor = oldCursor.parent;
      }
      while (newCursor.height > oldCursor.height) {
        connected.push(newCursor.hash);
        newCursor = newCursor.parent;
      }
      while (oldCursor !== newCursor) {
        disconnected.push(oldCursor.hash);
        connected.push(newCursor.hash);
        oldCursor = oldCursor.parent;
        newCursor = newCursor.parent;
      }
      connected.reverse();
      const activePath = [];
      for (let cursor = this.#bestTip; cursor; cursor = cursor.parent) activePath.push(cursor);
      this.#headers = activePath.reverse();
      reorganization = Object.freeze({
        forkHeight: oldCursor.height,
        disconnected: Object.freeze(disconnected),
        connected: Object.freeze(connected),
      });
    }
    return Object.freeze({
      height: this.height,
      tipHash: this.tipHash,
      chainWork: this.chainWork,
      reorganization,
    });
  }
}
