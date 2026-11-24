import { createHash, randomBytes } from "node:crypto";
import net from "node:net";
import {
  computeBasicFilterHeader,
  computeBasicFilterHash,
  verifyBasicFilterHeaderChain,
} from "./compact-filters.js";
import { verifyBlockPayload } from "./block-proofs.js";

const PROTOCOL_VERSION = 70016;
const MAX_HEADERS_PER_RESPONSE = 2000;
const MAX_HEADERS_LOCATORS = 101;
const NODE_NETWORK = 1n;
const NODE_WITNESS = 1n << 3n;
const NODE_COMPACT_FILTERS = 1n << 6n;
const NODE_NETWORK_LIMITED = 1n << 10n;
const MAX_MESSAGE_SIZE = 4 * 1024 * 1024;
const MAX_FILTER_HASHES = 2000;
const MAX_FILTERS_PER_REQUEST = 1000;
const MAX_FILTERS_PER_BATCH = 8;
const MAX_FILTER_SYNC_BYTES = 32 * 1024 * 1024;
const NETWORKS = Object.freeze({
  main: Object.freeze({ magic: Buffer.from("b31359a7", "hex"), port: 19333 }),
  test: Object.freeze({ magic: Buffer.from("b31359a8", "hex"), port: 29333 }),
  regtest: Object.freeze({ magic: Buffer.from("fabfb5da", "hex"), port: 18444 }),
});

function hash256(data) {
  return createHash("sha256").update(createHash("sha256").update(data).digest()).digest();
}

function encodeCompactSize(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("CompactSize value is invalid");
  if (value < 0xfd) return Buffer.from([value]);
  if (value <= 0xffff) {
    const result = Buffer.alloc(3);
    result[0] = 0xfd;
    result.writeUInt16LE(value, 1);
    return result;
  }
  const result = Buffer.alloc(5);
  result[0] = 0xfe;
  result.writeUInt32LE(value, 1);
  return result;
}

function parseCompactSize(payload, offset) {
  if (offset >= payload.length) throw new Error("Truncated CompactSize in peer message");
  const prefix = payload[offset];
  if (prefix < 0xfd) return { value: prefix, size: 1 };
  const width = prefix === 0xfd ? 2 : prefix === 0xfe ? 4 : 8;
  if (offset + 1 + width > payload.length) throw new Error("Truncated CompactSize in peer message");
  let value = 0n;
  for (let i = width; i > 0; i--) value = (value << 8n) | BigInt(payload[offset + i]);
  if ((width === 2 && value < 0xfdn) ||
      (width === 4 && value <= 0xffffn) ||
      (width === 8 && value <= 0xffffffffn)) {
    throw new Error("Non-canonical CompactSize in peer message");
  }
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Peer message CompactSize is too large");
  return { value: Number(value), size: width + 1 };
}

function wireHash(displayHash, name) {
  if (typeof displayHash !== "string" || !/^[0-9a-f]{64}$/iu.test(displayHash)) {
    throw new TypeError(`${name} must be a 32-byte display-order hash`);
  }
  return Buffer.from(displayHash, "hex").reverse();
}

function displayHash(wireBytes) {
  return Buffer.from(wireBytes).reverse().toString("hex");
}

function encodeNetworkAddress(port = 0) {
  const result = Buffer.alloc(26);
  result.writeBigUInt64LE(0n, 0);
  result.set(Buffer.from("00000000000000000000ffff00000000", "hex"), 8);
  result.writeUInt16BE(port, 24);
  return result;
}

function makeVersionPayload(port) {
  const userAgent = Buffer.from("/BI3LYX-light:0.1.0/", "ascii");
  const nonce = randomBytes(8);
  const result = Buffer.alloc(4 + 8 + 8 + 26 + 26 + 8 + 1 + userAgent.length + 4 + 1);
  let offset = 0;
  result.writeInt32LE(PROTOCOL_VERSION, offset); offset += 4;
  result.writeBigUInt64LE(NODE_WITNESS, offset); offset += 8;
  result.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000)), offset); offset += 8;
  encodeNetworkAddress(port).copy(result, offset); offset += 26;
  encodeNetworkAddress().copy(result, offset); offset += 26;
  nonce.copy(result, offset); offset += 8;
  encodeCompactSize(userAgent.length).copy(result, offset); offset += 1;
  userAgent.copy(result, offset); offset += userAgent.length;
  result.writeInt32LE(0, offset); offset += 4;
  result.writeUInt8(0, offset);
  return result;
}

function parseVersion(payload) {
  if (payload.length < 20) throw new Error("Peer version message is truncated");
  const version = payload.readInt32LE(0);
  const services = payload.readBigUInt64LE(4);
  if (version < 106) throw new Error("Peer protocol version is too old");
  const userAgentOffset = 4 + 8 + 8 + 26 + 26 + 8;
  const userAgentLength = parseCompactSize(payload, userAgentOffset);
  const start = userAgentOffset + userAgentLength.size;
  const end = start + userAgentLength.value;
  if (end + 4 > payload.length) throw new Error("Peer version user-agent field is truncated");
  const startHeight = payload.readInt32LE(end);
  return Object.freeze({ version, services, startHeight });
}

function encodeMessage(magic, command, payload) {
  if (!/^[a-z0-9]{1,12}$/u.test(command)) throw new TypeError("Invalid P2P message command");
  if (payload.length > MAX_MESSAGE_SIZE) throw new RangeError("P2P message payload is too large");
  const header = Buffer.alloc(24);
  magic.copy(header, 0);
  header.write(command, 4, "ascii");
  header.writeUInt32LE(payload.length, 16);
  hash256(payload).copy(header, 20, 0, 4);
  return Buffer.concat([header, payload]);
}

function parseCFHeaders(payload, expectedStopHash) {
  if (payload.length < 65) throw new Error("cfheaders message is truncated");
  if (payload[0] !== 0) throw new Error("Peer returned an unsupported compact-filter type");
  const stopHash = displayHash(payload.subarray(1, 33));
  if (stopHash !== expectedStopHash.toLowerCase()) {
    throw new Error("Peer cfheaders stop hash does not match the request");
  }
  const previousHeader = displayHash(payload.subarray(33, 65));
  const compactSize = parseCompactSize(payload, 65);
  if (compactSize.value > MAX_FILTER_HASHES) throw new Error("Peer returned too many compact filter hashes");
  const offset = 65 + compactSize.size;
  if (offset + compactSize.value * 32 !== payload.length) {
    throw new Error("cfheaders message length does not match its filter-hash count");
  }
  const filterHashes = [];
  for (let i = 0; i < compactSize.value; i++) {
    const start = offset + i * 32;
    filterHashes.push(displayHash(payload.subarray(start, start + 32)));
  }
  return Object.freeze({ stopHash, previousHeader, filterHashes: Object.freeze(filterHashes) });
}

function parseCFilter(payload) {
  if (payload.length < 34) throw new Error("cfilter message is truncated");
  if (payload[0] !== 0) throw new Error("Peer returned an unsupported compact-filter type");
  const blockHash = displayHash(payload.subarray(1, 33));
  const compactSize = parseCompactSize(payload, 33);
  const start = 33 + compactSize.size;
  if (start + compactSize.value !== payload.length) {
    throw new Error("cfilter message length does not match its encoded size");
  }
  return Object.freeze({
    blockHash,
    encodedFilter: Buffer.from(payload.subarray(start)),
  });
}

function parseCFCheckpoints(payload, expectedStopHash) {
  if (payload.length < 33) throw new Error("cfcheckpt message is truncated");
  if (payload[0] !== 0) throw new Error("Peer returned an unsupported compact-filter type");
  const stopHash = displayHash(payload.subarray(1, 33));
  if (stopHash !== expectedStopHash.toLowerCase()) {
    throw new Error("Peer cfcheckpt stop hash does not match the request");
  }
  const compactSize = parseCompactSize(payload, 33);
  if (compactSize.value > 100_000) throw new Error("Peer returned too many filter checkpoints");
  const offset = 33 + compactSize.size;
  if (offset + compactSize.value * 32 !== payload.length) {
    throw new Error("cfcheckpt message length does not match its checkpoint count");
  }
  const headers = [];
  for (let i = 0; i < compactSize.value; i++) {
    const start = offset + i * 32;
    headers.push(displayHash(payload.subarray(start, start + 32)));
  }
  return Object.freeze({ stopHash, headers: Object.freeze(headers) });
}

function parseHeaders(payload) {
  const compactSize = parseCompactSize(payload, 0);
  if (compactSize.value > MAX_HEADERS_PER_RESPONSE) throw new Error("Peer returned too many block headers");
  let offset = compactSize.size;
  const headers = [];
  for (let i = 0; i < compactSize.value; i++) {
    if (offset + 80 > payload.length) throw new Error("headers message is truncated");
    headers.push(Buffer.from(payload.subarray(offset, offset + 80)));
    offset += 80;
    const transactionCount = parseCompactSize(payload, offset);
    if (transactionCount.value !== 0) throw new Error("headers message contains a non-zero transaction count");
    offset += transactionCount.size;
  }
  if (offset !== payload.length) throw new Error("headers message contains trailing bytes");
  return Object.freeze(headers);
}

function formatIPv6(bytes) {
  const groups = [];
  for (let offset = 0; offset < 16; offset += 2) groups.push(bytes.readUInt16BE(offset).toString(16));
  return groups.join(":");
}

function parsePeerAddresses(payload) {
  const compactSize = parseCompactSize(payload, 0);
  if (compactSize.value > 1000) throw new Error("Peer returned too many addresses");
  let offset = compactSize.size;
  const addresses = [];
  for (let index = 0; index < compactSize.value; index++) {
    if (offset + 30 > payload.length) throw new Error("addr message is truncated");
    offset += 4;
    const services = payload.readBigUInt64LE(offset);
    offset += 8;
    const addressBytes = payload.subarray(offset, offset + 16);
    offset += 16;
    const port = payload.readUInt16BE(offset);
    offset += 2;
    if (port === 0 ||
        (services & NODE_COMPACT_FILTERS) === 0n ||
        (services & NODE_WITNESS) === 0n ||
        (services & (NODE_NETWORK | NODE_NETWORK_LIMITED)) === 0n) {
      continue;
    }
    const isIPv4Mapped = addressBytes.subarray(0, 10).every((byte) => byte === 0) &&
      addressBytes[10] === 0xff && addressBytes[11] === 0xff;
    const host = isIPv4Mapped
      ? [...addressBytes.subarray(12)].join(".")
      : formatIPv6(Buffer.from(addressBytes));
    addresses.push(Object.freeze({ host, port }));
  }
  if (offset !== payload.length) throw new Error("addr message contains trailing bytes");
  return Object.freeze(addresses);
}

export class BIP157FilterPeer {
  #socket;
  #magic;
  #queue = [];
  #waiters = [];
  #buffer = Buffer.alloc(0);
  #closedError;
  #handshake;
  #remoteVersion;
  #disconnectListeners = new Set();

  constructor(socket, magic) {
    this.#socket = socket;
    this.#magic = magic;
    socket.setNoDelay(true);
    socket.on("data", (chunk) => this.#onData(chunk));
    socket.on("error", (error) => this.#fail(error));
    socket.on("close", () => this.#fail(new Error("P2P peer disconnected")));
  }

  static async connect({ host, port, network = "main", timeoutMs = 10_000 }) {
    if (typeof host !== "string" || host.length === 0) throw new TypeError("Peer host is required");
    const selectedNetwork = NETWORKS[network];
    if (!selectedNetwork) throw new RangeError("Unsupported BI3LYX P2P network");
    if (!Number.isInteger(port ?? selectedNetwork.port) || (port ?? selectedNetwork.port) < 1 ||
        (port ?? selectedNetwork.port) > 65535) {
      throw new RangeError("P2P port is invalid");
    }
    if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000) {
      throw new RangeError("P2P timeout must be between 100 and 120000 milliseconds");
    }

    const socket = net.createConnection({ host, port: port ?? selectedNetwork.port });
    const peer = new BIP157FilterPeer(socket, selectedNetwork.magic);
    try {
      await peer.#connect(timeoutMs);
      await peer.#handshakeWith(timeoutMs, port ?? selectedNetwork.port);
      return peer;
    } catch (error) {
      peer.close();
      throw error;
    }
  }

  get remoteVersion() {
    return this.#remoteVersion;
  }

  get isClosed() {
    return this.#closedError !== undefined;
  }

  onDisconnect(listener) {
    if (typeof listener !== "function") throw new TypeError("Disconnect listener must be a function");
    if (this.#closedError) {
      listener(this.#closedError);
      return () => {};
    }
    this.#disconnectListeners.add(listener);
    return () => this.#disconnectListeners.delete(listener);
  }

  async #connect(timeoutMs) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#socket.destroy();
        reject(new Error("Timed out connecting to P2P peer"));
      }, timeoutMs);
      this.#socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
      this.#socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  async #handshakeWith(timeoutMs, port) {
    const versionPromise = this.#waitFor("version", timeoutMs);
    const verackPromise = this.#waitFor("verack", timeoutMs);
    void versionPromise.catch(() => {});
    void verackPromise.catch(() => {});
    await this.#send("version", makeVersionPayload(port));
    const remoteVersion = parseVersion((await versionPromise).payload);
    if (remoteVersion.version < PROTOCOL_VERSION) {
      throw new Error("Peer does not support the required P2P protocol version");
    }
    if ((remoteVersion.services & NODE_COMPACT_FILTERS) === 0n) {
      throw new Error("Peer does not advertise compact-filter service");
    }
    this.#remoteVersion = remoteVersion;
    await this.#send("verack", Buffer.alloc(0));
    await verackPromise;
    this.#handshake = true;
  }

  async #send(command, payload) {
    if (this.#closedError) throw this.#closedError;
    await new Promise((resolve, reject) => {
      this.#socket.write(encodeMessage(this.#magic, command, payload), (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  #onData(chunk) {
    try {
      this.#buffer = Buffer.concat([this.#buffer, chunk]);
      while (this.#buffer.length >= 24) {
        if (!this.#buffer.subarray(0, 4).equals(this.#magic)) {
          throw new Error("P2P peer sent an invalid network magic");
        }
        const commandBytes = this.#buffer.subarray(4, 16);
        const terminator = commandBytes.indexOf(0);
        const commandLength = terminator === -1 ? 12 : terminator;
        const command = commandBytes.subarray(0, commandLength).toString("ascii");
        if (!/^[a-z0-9]{1,12}$/u.test(command) ||
            (terminator !== -1 && commandBytes.subarray(terminator).some((byte) => byte !== 0))) {
          throw new Error("P2P peer sent an invalid message command");
        }
        const payloadSize = this.#buffer.readUInt32LE(16);
        if (payloadSize > MAX_MESSAGE_SIZE) throw new RangeError("P2P peer message exceeds the size limit");
        if (this.#buffer.length < 24 + payloadSize) return;
        const payload = this.#buffer.subarray(24, 24 + payloadSize);
        if (!hash256(payload).subarray(0, 4).equals(this.#buffer.subarray(20, 24))) {
          throw new Error("P2P peer message checksum is invalid");
        }
        this.#buffer = this.#buffer.subarray(24 + payloadSize);
        if (command === "ping" && payload.length === 8) {
          void this.#send("pong", payload).catch((error) => this.#fail(error));
        }
        this.#deliver(Object.freeze({ command, payload: Buffer.from(payload) }));
      }
    } catch (error) {
      this.#fail(error);
      this.#socket.destroy();
    }
  }

  #deliver(message) {
    const waiterIndex = this.#waiters.findIndex((waiter) => waiter.command === message.command);
    if (waiterIndex !== -1) {
      const [waiter] = this.#waiters.splice(waiterIndex, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return;
    }
    if (message.command === "version" || message.command === "verack" ||
        message.command === "cfheaders" || message.command === "cfilter" ||
        message.command === "cfcheckpt" || message.command === "addr" || message.command === "reject") {
      if (this.#queue.length >= 64) throw new Error("P2P peer sent too many unsolicited messages");
      this.#queue.push(message);
    }
  }

  #waitFor(command, timeoutMs) {
    if (this.#closedError) return Promise.reject(this.#closedError);
    const queuedIndex = this.#queue.findIndex((message) => message.command === command);
    if (queuedIndex !== -1) return Promise.resolve(this.#queue.splice(queuedIndex, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = {
        command,
        resolve,
        reject,
        timer: setTimeout(() => {
          const index = this.#waiters.indexOf(waiter);
          if (index !== -1) this.#waiters.splice(index, 1);
          reject(new Error(`Timed out waiting for P2P ${command} response`));
        }, timeoutMs),
      };
      this.#waiters.push(waiter);
    });
  }

  async #sendAndWaitFor(responseCommand, requestCommand, payload, timeoutMs) {
    const response = this.#waitFor(responseCommand, timeoutMs);
    void response.catch(() => {});
    await this.#send(requestCommand, payload);
    return response;
  }

  #fail(error) {
    if (this.#closedError) return;
    this.#closedError = error;
    for (const waiter of this.#waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    for (const listener of this.#disconnectListeners) listener(error);
    this.#disconnectListeners.clear();
  }

  #requireHandshake() {
    if (!this.#handshake) throw new Error("P2P handshake is not complete");
    if (this.#closedError) throw this.#closedError;
  }

  async getBasicFilterCheckpoints({ stopHash, timeoutMs = 10_000 }) {
    this.#requireHandshake();
    const stopHashBytes = wireHash(stopHash, "Stop block hash");
    const response = await this.#sendAndWaitFor(
      "cfcheckpt",
      "getcfcheckpt",
      Buffer.concat([Buffer.from([0]), stopHashBytes]),
      timeoutMs,
    );
    return parseCFCheckpoints(response.payload, stopHash);
  }

  async getPeerAddresses({ timeoutMs = 10_000 } = {}) {
    this.#requireHandshake();
    const response = await this.#sendAndWaitFor("addr", "getaddr", Buffer.alloc(0), timeoutMs);
    return parsePeerAddresses(response.payload);
  }

  async getBlockHeaders({ locators, stopHash, timeoutMs = 10_000 }) {
    this.#requireHandshake();
    if (!Array.isArray(locators) || locators.length === 0 || locators.length > MAX_HEADERS_LOCATORS) {
      throw new RangeError("Header request must contain 1 to 101 block locators");
    }
    const locatorBytes = locators.map((hash) => wireHash(hash, "Block locator"));
    const stopHashBytes = wireHash(stopHash, "Stop block hash");
    const count = encodeCompactSize(locatorBytes.length);
    const payload = Buffer.alloc(4 + count.length + locatorBytes.length * 32 + 32);
    payload.writeInt32LE(PROTOCOL_VERSION, 0);
    count.copy(payload, 4);
    let offset = 4 + count.length;
    for (const hash of locatorBytes) {
      hash.copy(payload, offset);
      offset += 32;
    }
    stopHashBytes.copy(payload, offset);
    const response = await this.#sendAndWaitFor("headers", "getheaders", payload, timeoutMs);
    return parseHeaders(response.payload);
  }

  async getVerifiedBlock({ blockHash, expectedHeader, timeoutMs = 20_000 }) {
    this.#requireHandshake();
    if ((this.#remoteVersion.services & (NODE_NETWORK | NODE_NETWORK_LIMITED)) === 0n) {
      throw new Error("Peer does not advertise block-serving capability");
    }
    if ((this.#remoteVersion.services & NODE_WITNESS) === 0n) {
      throw new Error("Peer does not advertise witness-block support");
    }
    const blockHashBytes = wireHash(blockHash, "Block hash");
    if (!(expectedHeader instanceof Uint8Array) || expectedHeader.length !== 80) {
      throw new TypeError("Expected validated block header must be 80 bytes");
    }
    const inventory = Buffer.alloc(37);
    inventory[0] = 1;
    inventory.writeUInt32LE(0x40000002, 1);
    blockHashBytes.copy(inventory, 5);
    const response = this.#waitFor("block", timeoutMs);
    void response.catch(() => {});
    try {
      await this.#send("getdata", inventory);
      const block = verifyBlockPayload((await response).payload, expectedHeader);
      if (block.blockHash !== blockHash.toLowerCase()) {
        throw new Error("Peer returned a block that does not match the requested hash");
      }
      return block;
    } catch (error) {
      this.close();
      throw error;
    }
  }

  async getBasicFilterHeaders({
    startHeight,
    stopHeight,
    stopHash,
    expectedPreviousHeader,
    expectedStopHeader,
    timeoutMs = 10_000,
  }) {
    this.#requireHandshake();
    if (!Number.isInteger(startHeight) || startHeight < 0 || startHeight > 0xffffffff) {
      throw new RangeError("Filter start height is invalid");
    }
    if (!Number.isInteger(stopHeight) || stopHeight < startHeight || stopHeight > 0xffffffff ||
        stopHeight - startHeight + 1 > MAX_FILTER_HASHES) {
      throw new RangeError("Filter header range must contain 1 to 2000 blocks");
    }
    wireHash(expectedPreviousHeader, "Expected previous filter header");
    if (expectedStopHeader !== undefined) wireHash(expectedStopHeader, "Expected stop filter header");
    const stopHashBytes = wireHash(stopHash, "Stop block hash");
    const payload = Buffer.alloc(37);
    payload[0] = 0;
    payload.writeUInt32LE(startHeight, 1);
    stopHashBytes.copy(payload, 5);
    const response = await this.#sendAndWaitFor("cfheaders", "getcfheaders", payload, timeoutMs);
    const headers = parseCFHeaders(response.payload, stopHash);
    if (headers.previousHeader !== expectedPreviousHeader.toLowerCase()) {
      throw new Error("Peer cfheaders previous header does not match the trusted local anchor");
    }
    if (headers.filterHashes.length !== stopHeight - startHeight + 1) {
      throw new Error("Peer cfheaders count does not match the requested block-height range");
    }
    let computedStopHeader = headers.previousHeader;
    for (const filterHash of headers.filterHashes) {
      computedStopHeader = computeBasicFilterHeader(filterHash, computedStopHeader);
    }
    if (expectedStopHeader !== undefined && !verifyBasicFilterHeaderChain({
      previousHeader: headers.previousHeader,
      filterHashes: headers.filterHashes,
      expectedHeader: expectedStopHeader,
    })) {
      throw new Error("Peer cfheaders do not match the expected stop filter-header checkpoint");
    }
    return Object.freeze({
      ...headers,
      computedStopHeader,
      commitmentVerified: expectedStopHeader !== undefined,
    });
  }

  async getBasicFilters({ startHeight, blockHashes, expectedFilterHashes, timeoutMs = 10_000 }) {
    this.#requireHandshake();
    if (!Number.isInteger(startHeight) || startHeight < 0 || startHeight > 0xffffffff) {
      throw new RangeError("Filter start height is invalid");
    }
    if (!Array.isArray(blockHashes) || blockHashes.length === 0 ||
        blockHashes.length > MAX_FILTERS_PER_REQUEST) {
      throw new RangeError("Request must contain 1 to 1000 known block hashes");
    }
    if (!Array.isArray(expectedFilterHashes) || expectedFilterHashes.length !== blockHashes.length) {
      throw new TypeError("Expected filter hashes must correspond to every requested block");
    }
    const blockHashBytes = blockHashes.map((hash) => wireHash(hash, "Block hash"));
    const responses = [];
    let totalBytes = 0;
    try {
      for (let batchStart = 0; batchStart < blockHashes.length; batchStart += MAX_FILTERS_PER_BATCH) {
        const batchEnd = Math.min(batchStart + MAX_FILTERS_PER_BATCH, blockHashes.length);
        const stopHash = blockHashBytes[batchEnd - 1];
        const payload = Buffer.alloc(37);
        payload[0] = 0;
        payload.writeUInt32LE(startHeight + batchStart, 1);
        stopHash.copy(payload, 5);
        const pending = [];
        for (let index = batchStart; index < batchEnd; index++) {
          const response = this.#waitFor("cfilter", timeoutMs);
          void response.catch(() => {});
          pending.push(response);
        }
        await this.#send("getcfilters", payload);
        const messages = await Promise.all(pending);
        for (let batchOffset = 0; batchOffset < messages.length; batchOffset++) {
          const index = batchStart + batchOffset;
          const filter = parseCFilter(messages[batchOffset].payload);
          if (filter.blockHash !== blockHashes[index].toLowerCase()) {
            throw new Error("Peer returned a compact filter for an unexpected block");
          }
          if (computeBasicFilterHash(filter.encodedFilter) !== expectedFilterHashes[index].toLowerCase()) {
            throw new Error("Compact filter hash does not match the verified cfheaders commitment");
          }
          totalBytes += filter.encodedFilter.length;
          if (totalBytes > MAX_FILTER_SYNC_BYTES) {
            throw new RangeError("Compact filter batch exceeds the 32 MiB response limit");
          }
          responses.push(filter);
        }
      }
    } catch (error) {
      this.close();
      throw error;
    }
    return Object.freeze(responses);
  }

  async relayRawTransaction(transactionHex) {
    this.#requireHandshake();
    if ((this.#remoteVersion.services & NODE_WITNESS) === 0n) {
      throw new Error("Peer does not advertise witness-transaction support");
    }
    if (typeof transactionHex !== "string" || transactionHex.length < 20 ||
        transactionHex.length > MAX_MESSAGE_SIZE * 2 || transactionHex.length % 2 !== 0 ||
        !/^(?:[0-9a-f]{2})+$/iu.test(transactionHex)) {
      throw new TypeError("Raw transaction must be bounded, even-length hexadecimal data");
    }
    await this.#send("tx", Buffer.from(transactionHex, "hex"));
    return Object.freeze({ messageWrittenToPeer: true });
  }

  close() {
    this.#socket.destroy();
    this.#fail(new Error("P2P connection closed by wallet"));
  }
}
