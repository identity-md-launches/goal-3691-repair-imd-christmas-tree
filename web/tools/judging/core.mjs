import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodeFunctionResult, encodeFunctionData, getAddress, isAddress } from 'viem';

export const ABI_PATH = fileURLToPath(new URL('../../public/abi/ImdChristmasTree.json', import.meta.url));
const ABI_BYTES = readFileSync(ABI_PATH);
export const ABI = JSON.parse(ABI_BYTES.toString('utf8'));
export const ABI_SHA256 = sha256(ABI_BYTES);
export const FORMAT = 'imd-judging-snapshot-v1';
export const RESULT_FORMAT = 'imd-judging-result-v1';
export const ZERO_HASH = `0x${'0'.repeat(64)}`;
export const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;

function sha256(bytes) { return `0x${createHash('sha256').update(bytes).digest('hex')}`; }
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
export function digestSnapshot(snapshot) {
  const { digest: _digest, ...body } = snapshot;
  return sha256(Buffer.from(canonical(body), 'utf8'));
}
const dec = value => String(value);
const low = value => value.toLowerCase();
const positiveInt = value => Number.isSafeInteger(value) && value >= 0;
const decimal = value => typeof value === 'string' && value.length <= 78 && /^(0|[1-9][0-9]*)$/.test(value);
const hash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value);
const byteHex = value => typeof value === 'string' && /^0x(?:[0-9a-f]{2})*$/.test(value);
function address(value) { return typeof value === 'string' && isAddress(value, { strict: false }) && value === low(value); }
function problem(code, detail) { return { code, detail }; }

export async function assertCanonical(client, block) {
  const atHeight = await client.getBlock({ blockNumber: BigInt(block.number), includeTransactions: false });
  if (!atHeight.hash || atHeight.number !== BigInt(block.number) || low(atHeight.hash) !== low(block.hash)) throw new Error('BLOCK_REORG: block hash is no longer canonical at its height');
  return atHeight;
}

// Read the byte strings from the raw ABI result. Solidity strings are arbitrary bytes; a normal
// ABI string decoder can replace invalid UTF-8 and lose the bytes that the contract recorded.
export function decodeWishPage(raw) {
  if (typeof raw !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(raw)) throw new Error('Invalid wishesPage ABI response');
  const hex = raw.slice(2).toLowerCase();
  function word(at) {
    if (!Number.isSafeInteger(at) || at < 0 || at + 32 > hex.length / 2) throw new Error('Truncated wishesPage ABI response');
    return BigInt(`0x${hex.slice(at * 2, (at + 32) * 2)}`);
  }
  function offset(value) {
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Oversized wishesPage ABI offset');
    return Number(value);
  }
  const base = offset(word(0));
  const length = offset(word(base));
  if (length > 10000) throw new Error('Oversized wishesPage response');
  const heads = base + 32;
  if (heads + 32 * length > hex.length / 2) throw new Error('Truncated wishesPage heads');
  const out = [];
  for (let i = 0; i < length; i++) {
    const tuple = heads + offset(word(heads + i * 32));
    const authorWord = word(tuple);
    if (authorWord >> 160n) throw new Error('Invalid author ABI word');
    const author = low(getAddress(`0x${authorWord.toString(16).padStart(40, '0')}`));
    const stringAt = tuple + offset(word(tuple + 32));
    const byteLength = offset(word(stringAt));
    const from = stringAt + 32;
    if (from + byteLength > hex.length / 2) throw new Error('Truncated wish bytes');
    const wishBytes = `0x${hex.slice(from * 2, (from + byteLength) * 2)}`;
    out.push({ author, wishBytes });
  }
  return out;
}

function wishText(wishBytes) {
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.from(wishBytes.slice(2), 'hex'));
}

function reader(client, contract, blockHash) {
  return async (functionName, args = []) => {
    const data = encodeFunctionData({ abi: ABI, functionName, args });
    const raw = await client.request({ method: 'eth_call', params: [{ to: contract, data }, { blockHash, requireCanonical: true }] });
    if (typeof raw !== 'string' || raw === '0x') throw new Error(`${functionName}: empty pinned call`);
    return functionName === 'wishesPage' ? decodeWishPage(raw) : decodeFunctionResult({ abi: ABI, functionName, data: raw });
  };
}

async function readState(read) {
  const names = [
    'SLOT_COUNT', 'wishCount', 'ornamentCount', 'deadline', 'settlementWindow', 'settlementEnd', 'launched',
    'outcome', 'refundsAvailable', 'failureRule', 'failureRuleConfigured', 'judgingPolicySha256',
    'judgingPolicyURI', 'slotData', 'judge', 'owner', 'pendingOwner', 'feeBeneficiary', 'treasury',
  ];
  const values = await Promise.all(names.map(name => read(name)));
  const state = Object.fromEntries(names.map((name, i) => [name, values[i]]));
  state.shares = await Promise.all(Array.from({ length: 10 }, (_, i) => read('winnerSharesBps', [BigInt(i)])));
  return state;
}

function stateFields(state) {
  return {
    counts: { wishCount: dec(state.wishCount), eligibleCount: dec(state.wishCount), ornamentCount: dec(state.ornamentCount), slotCount: Number(state.SLOT_COUNT) },
    cutoff: { deadlineUtc: dec(state.deadline), settlementWindowSeconds: dec(state.settlementWindow), settlementEndUtc: dec(state.settlementEnd) },
    commitments: {
      judgingPolicySha256: low(state.judgingPolicySha256), judgingPolicyURI: state.judgingPolicyURI,
      slotDataVersion: Number(state.slotData[0]), slotDataSha256: low(state.slotData[1]),
      judge: low(state.judge), winnerSharesBps: state.shares.map(Number),
      failureRule: Number(state.failureRule), failureRuleConfigured: state.failureRuleConfigured,
      launched: state.launched, outcome: Number(state.outcome),
      owner: low(state.owner), pendingOwner: low(state.pendingOwner), feeBeneficiary: low(state.feeBeneficiary),
    },
    finance: { treasuryWei: dec(state.treasury), refundsAvailable: state.refundsAvailable },
  };
}

export async function exportSnapshot(client, { chainId, contract, blockNumber, confirmations = 2, pageSize = 100 }) {
  if (!positiveInt(chainId) || !isAddress(contract, { strict: false })) throw new Error('Invalid chain or contract');
  if (!positiveInt(confirmations) || !positiveInt(pageSize) || pageSize < 1 || pageSize > 1000) throw new Error('Invalid confirmations or page size');
  const actualChain = await client.getChainId();
  if (actualChain !== chainId) throw new Error(`CHAIN_MISMATCH: expected ${chainId}, RPC returned ${actualChain}`);
  const head = await client.getBlockNumber();
  const chosen = blockNumber === undefined ? (head > BigInt(confirmations) ? head - BigInt(confirmations) : head) : BigInt(blockNumber);
  if (chosen > head) throw new Error('Requested block is above the RPC head');
  const block = await client.getBlock({ blockNumber: chosen, includeTransactions: false });
  if (!block.hash || block.number !== chosen) throw new Error('Block has no matching hash or number');
  const pinned = { number: dec(chosen), hash: low(block.hash), timestampUtc: dec(block.timestamp), confirmations };
  const read = reader(client, contract, block.hash);
  const state = await readState(read);
  const total = state.wishCount;
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Wish count exceeds safe indexing');
  const entries = [], pages = [];
  for (let start = 0n; start < total; start += BigInt(pageSize)) {
    const count = total - start < BigInt(pageSize) ? total - start : BigInt(pageSize);
    const page = await read('wishesPage', [start, count]);
    if (page.length !== Number(count)) throw new Error(`INCOMPLETE_PAGE: start ${start}, expected ${count}, received ${page.length}`);
    pages.push({ start: dec(start), requested: Number(count), returned: page.length });
    for (let i = 0; i < page.length; i++) {
      entries.push({ id: dec(start + BigInt(i)), author: page[i].author, wishBytes: page[i].wishBytes });
    }
  }
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.author)) throw new Error(`DUPLICATE_AUTHOR: wish ${entry.id}`);
    seen.add(entry.author);
  }
  const atEnd = await assertCanonical(client, pinned);
  if (dec(atEnd.timestamp) !== pinned.timestampUtc) throw new Error('BLOCK_REORG: timestamp changed');
  const snapshot = {
    format: FORMAT,
    source: { chainId, contract: low(contract), abiSha256: ABI_SHA256 },
    block: pinned,
    ...stateFields(state),
    pagination: { pageSize, pages },
    entries,
  };
  snapshot.digest = digestSnapshot(snapshot);
  return snapshot;
}

export function judgingView(snapshot) {
  return {
    format: 'imd-judging-view-v1', snapshotDigest: snapshot.digest,
    entries: snapshot.entries.map(e => ({ wishId: e.id, author: e.author, wishBytes: e.wishBytes, wishText: wishText(e.wishBytes) })),
  };
}

export function inspectSnapshot(snapshot) {
  const issues = [];
  const add = (code, detail) => issues.push(problem(code, detail));
  if (!snapshot || snapshot.format !== FORMAT) return [problem('SNAPSHOT_FORMAT', 'Unknown snapshot format')];
  if (!snapshot.source || !positiveInt(snapshot.source.chainId) || !address(snapshot.source.contract) || snapshot.source.abiSha256 !== ABI_SHA256) add('SNAPSHOT_SOURCE', 'Chain, contract or imported ABI is invalid');
  if (!snapshot.block || !decimal(snapshot.block.number) || !hash(snapshot.block.hash) || !decimal(snapshot.block.timestampUtc) || !positiveInt(snapshot.block.confirmations)) add('SNAPSHOT_BLOCK', 'Missing block number/hash provenance');
  if (!snapshot.counts || !decimal(snapshot.counts.wishCount) || snapshot.counts.eligibleCount !== snapshot.counts.wishCount || !decimal(snapshot.counts.ornamentCount) || snapshot.counts.slotCount !== 10000) add('SNAPSHOT_COUNTS', 'Invalid recorded counts');
  if (!snapshot.cutoff || !decimal(snapshot.cutoff.deadlineUtc) || !decimal(snapshot.cutoff.settlementWindowSeconds) || !decimal(snapshot.cutoff.settlementEndUtc)) add('SNAPSHOT_CUTOFF', 'Invalid UTC cutoff or settlement window');
  if (
    !snapshot.commitments || !hash(snapshot.commitments.judgingPolicySha256)
    || typeof snapshot.commitments.judgingPolicyURI !== 'string'
    || !hash(snapshot.commitments.slotDataSha256)
    || !positiveInt(snapshot.commitments.slotDataVersion)
    || !address(snapshot.commitments.judge) || !address(snapshot.commitments.owner)
    || !address(snapshot.commitments.pendingOwner) || !address(snapshot.commitments.feeBeneficiary)
    || !positiveInt(snapshot.commitments.failureRule)
    || typeof snapshot.commitments.failureRuleConfigured !== 'boolean'
    || typeof snapshot.commitments.launched !== 'boolean'
    || !positiveInt(snapshot.commitments.outcome)
    || !Array.isArray(snapshot.commitments.winnerSharesBps)
    || snapshot.commitments.winnerSharesBps.length !== 10
    || !snapshot.commitments.winnerSharesBps.every(v => Number.isInteger(v) && v >= 0 && v <= 10000)
  ) add('SNAPSHOT_COMMITMENTS', 'Invalid policy, judge, shares or terms');
  if (!snapshot.finance || !decimal(snapshot.finance.treasuryWei) || typeof snapshot.finance.refundsAvailable !== 'boolean') add('SNAPSHOT_FINANCE', 'Invalid treasury or refund flag');
  if (!Array.isArray(snapshot.entries) || !snapshot.pagination || !positiveInt(snapshot.pagination.pageSize) || snapshot.pagination.pageSize < 1 || !Array.isArray(snapshot.pagination.pages)) {
    add('INCOMPLETE_PAGINATION', 'Missing entries or page manifest');
  } else if (snapshot.counts && decimal(snapshot.counts.wishCount)) {
    const count = BigInt(snapshot.counts.wishCount);
    if (BigInt(snapshot.entries.length) !== count) add('INCOMPLETE_PAGINATION', 'Entry count differs from onchain count');
    const expectedPages = count === 0n ? 0n : (count + BigInt(snapshot.pagination.pageSize) - 1n) / BigInt(snapshot.pagination.pageSize);
    if (BigInt(snapshot.pagination.pages.length) !== expectedPages) add('INCOMPLETE_PAGINATION', 'Page count is incomplete');
    for (let i = 0; i < snapshot.pagination.pages.length; i++) {
      const p = snapshot.pagination.pages[i];
      const start = BigInt(i) * BigInt(snapshot.pagination.pageSize);
      const length = Number(count - start < BigInt(snapshot.pagination.pageSize) ? count - start : BigInt(snapshot.pagination.pageSize));
      if (!p || p.start !== dec(start) || p.requested !== length || p.returned !== length) add('INCOMPLETE_PAGINATION', `Page ${i} is incomplete or out of order`);
    }
    const authors = new Set();
    for (let i = 0; i < snapshot.entries.length; i++) {
      const e = snapshot.entries[i];
      if (!e || e.id !== dec(i) || !address(e.author) || !byteHex(e.wishBytes)) add('SNAPSHOT_ENTRY', `Entry ${i} has invalid ID, author or wish bytes`);
      else if (authors.has(e.author)) add('DUPLICATE_AUTHOR', `Author repeated at wish ${i}`);
      else authors.add(e.author);
    }
  }
  if (!hash(snapshot.digest) || snapshot.digest !== digestSnapshot(snapshot)) add('SNAPSHOT_DIGEST', 'Canonical snapshot digest differs');
  return issues;
}

function same(a, b) { return canonical(a) === canonical(b); }

function inspectProposal(snapshot, proposal, add) {
  if (!proposal || proposal.format !== RESULT_FORMAT) { add('RESULT_FORMAT', 'Unknown result format'); return; }
  if (!same(proposal.source, snapshot.source)) add('RESULT_SOURCE', 'Result chain, contract or ABI differs from snapshot');
  if (!same(proposal.block, { number: snapshot.block.number, hash: snapshot.block.hash })) add('RESULT_BLOCK', 'Result block number/hash differs from snapshot');
  if (proposal.snapshotDigest !== snapshot.digest) add('RESULT_DIGEST', 'Result names another snapshot digest');
  if (proposal.policySha256 !== snapshot.commitments.judgingPolicySha256) add('RESULT_POLICY', 'Result policy commitment differs');
  if (proposal.judge !== snapshot.commitments.judge) add('RESULT_JUDGE', 'Result judge differs');
  if (!same(proposal.winnerSharesBps, snapshot.commitments.winnerSharesBps)) add('RESULT_SHARES', 'Result shares differ');
  if (!Array.isArray(proposal.winners) || proposal.winners.length !== 10) { add('WINNER_COUNT', 'Exactly ten ordered winners are required'); return; }
  const seen = new Set();
  const treasury = snapshot.finance && decimal(snapshot.finance.treasuryWei) ? BigInt(snapshot.finance.treasuryWei) : 0n;
  const shares = snapshot.commitments?.winnerSharesBps;
  const validShares = Array.isArray(shares) && shares.length === 10 && shares.every(v => Number.isInteger(v) && v >= 0 && v <= 10000);
  const lastPositive = validShares ? shares.findLastIndex(v => v !== 0) : -1;
  let remaining = treasury;
  for (let i = 0; i < 10; i++) {
    const w = proposal.winners[i];
    if (!w || !decimal(w.wishId)) { add('WINNER_ID', `Winner ${i} has no integer wish ID`); continue; }
    if (seen.has(w.wishId)) add('DUPLICATE_WINNER', `Wish ID ${w.wishId} appears twice`);
    seen.add(w.wishId);
    const index = BigInt(w.wishId);
    if (index >= BigInt(snapshot.entries?.length ?? 0)) add('WINNER_RANGE', `Wish ID ${w.wishId} is out of range`);
    else if (w.author !== snapshot.entries[Number(index)].author) add('WINNER_AUTHOR', `Author differs for wish ID ${w.wishId}`);
    if (!decimal(w.prizeWei)) add('PRIZE_FORMAT', `Winner ${i} prize is not unsigned integer wei`);
    if (validShares && lastPositive >= 0) {
      const expected = i === lastPositive ? remaining : treasury * BigInt(shares[i]) / 10000n;
      remaining -= expected;
      if (decimal(w.prizeWei) && BigInt(w.prizeWei) !== expected) add('PRIZE_AMOUNT', `Winner ${i} expected ${expected} wei`);
    }
  }
}

function inspectTerms(snapshot, current, add) {
  const c = snapshot.commitments;
  const cutoff = snapshot.cutoff;
  if (!c || !cutoff || !snapshot.finance) return;
  if (!c.launched || !c.failureRuleConfigured || c.failureRule !== 0 || c.judgingPolicySha256 === ZERO_HASH || c.slotDataVersion < 1 || c.slotDataSha256 === ZERO_HASH || c.judge === ZERO_ADDRESS || c.judge === c.owner || c.judge === c.pendingOwner || c.judge === c.feeBeneficiary || !Array.isArray(c.winnerSharesBps) || c.winnerSharesBps.reduce((a, b) => a + b, 0) !== 10000 || BigInt(cutoff.deadlineUtc) === 0n || BigInt(cutoff.settlementWindowSeconds) === 0n || BigInt(cutoff.settlementEndUtc) !== BigInt(cutoff.deadlineUtc) + BigInt(cutoff.settlementWindowSeconds)) add('TERMS_UNSET', 'Frozen launch, policy, judge, shares, slot data, deadline or refund terms are missing');
  if (BigInt(snapshot.block.timestampUtc) < BigInt(cutoff.deadlineUtc)) add('SNAPSHOT_BEFORE_CUTOFF', 'Snapshot predates the entry deadline');
  if (BigInt(snapshot.counts.wishCount) < 10n) add('ENTRY_SHORTFALL', 'Fewer than ten wishes were recorded');
  if (c.outcome !== 0 || snapshot.finance.refundsAvailable) add('OUTCOME_CLOSED', 'Snapshot outcome/refund state disallows settlement');
  if (current) {
    if (current.counts.wishCount !== snapshot.counts.wishCount || current.finance.treasuryWei !== snapshot.finance.treasuryWei) add('STATE_CHANGED', 'Current wish count or treasury differs from snapshot');
    if (!same(current.cutoff, cutoff) || !same(current.commitments, c)) add('STATE_CHANGED', 'Current terms or outcome differ from snapshot');
    if (!current.commitments.launched || current.commitments.outcome !== 0 || current.finance.refundsAvailable || BigInt(current.blockTime) < BigInt(cutoff.deadlineUtc) || BigInt(current.blockTime) >= BigInt(cutoff.settlementEndUtc)) add('TIMING_OR_OUTCOME', 'Current chain time, refund state or outcome disallows settlement');
  }
}

export async function validateResult(client, { chainId, contract }, snapshot, proposal) {
  const problems = inspectSnapshot(snapshot);
  const add = (code, detail) => problems.push(problem(code, detail));
  const report = {
    format: 'imd-judging-validation-v1', unsigned: true, snapshotDigest: snapshot?.digest ?? null,
    source: snapshot?.source ?? null, snapshotBlock: snapshot?.block ?? null,
    checkedAtBlock: null, settlementReady: false, problems, settleArgs: null,
  };
  if (problems.length) return report;
  if (snapshot.source.chainId !== chainId || snapshot.source.contract !== low(contract)) add('SOURCE_MISMATCH', 'CLI chain or contract differs from snapshot');
  inspectProposal(snapshot, proposal, add);
  if (problems.length) return report;
  let actual;
  try {
    actual = await exportSnapshot(client, { chainId, contract, blockNumber: snapshot.block.number, confirmations: snapshot.block.confirmations, pageSize: snapshot.pagination.pageSize });
  } catch (error) {
    const message = String(error?.message ?? '');
    const code = message.includes('BLOCK_REORG') ? 'BLOCK_REORG' : message.includes('INCOMPLETE_PAGE') ? 'INCOMPLETE_PAGINATION' : 'ONCHAIN_READ_FAILED';
    add(code, 'Canonical snapshot could not be verified at the recorded block');
    return report;
  }
  if (actual.block.hash !== snapshot.block.hash) add('BLOCK_REORG', 'Recorded snapshot block was replaced at its height');
  else if (actual.digest !== snapshot.digest) add('ONCHAIN_SNAPSHOT_MISMATCH', 'Snapshot differs from canonical onchain wishes, terms or balances');
  if (problems.length) return report;
  let current;
  try {
    const head = await client.getBlockNumber();
    const block = await client.getBlock({ blockNumber: head, includeTransactions: false });
    if (!block.hash) throw new Error('Current block has no hash');
    const read = reader(client, contract, block.hash);
    current = { ...stateFields(await readState(read)), blockTime: dec(block.timestamp) };
    await assertCanonical(client, { number: dec(head), hash: block.hash });
    report.checkedAtBlock = { number: dec(head), hash: low(block.hash), timestampUtc: dec(block.timestamp) };
  } catch {
    add('CURRENT_READ_FAILED', 'Current canonical state could not be verified');
    return report;
  }
  inspectTerms(snapshot, current, add);
  report.settlementReady = problems.length === 0;
  if (report.settlementReady) report.settleArgs = { wishIds: proposal.winners.map(w => w.wishId) };
  return report;
}
