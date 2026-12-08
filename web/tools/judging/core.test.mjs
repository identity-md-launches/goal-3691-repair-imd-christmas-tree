import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { decodeFunctionData, encodeFunctionResult } from 'viem';
import { runCli } from './cli.mjs';
import {
  ABI, ABI_SHA256, RESULT_FORMAT, decodeWishPage, digestSnapshot, exportSnapshot,
  inspectSnapshot, judgingView, validateResult,
} from './core.mjs';

const CHAIN = 11155111;
const CONTRACT = '0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f';
const H0 = `0x${'a1'.repeat(32)}`;
const H1 = `0x${'b2'.repeat(32)}`;
const POLICY = `0x${'c3'.repeat(32)}`;
const SLOT = `0x${'d4'.repeat(32)}`;
const addr = n => `0x${n.toString(16).padStart(40, '0')}`;
const clone = object => structuredClone(object);

// Origin belongs only to the fixture. The contract's wishesPage has no purchase flag.
function fixture() {
  const entries = Array.from({ length: 12 }, (_, i) => ({
    author: addr(i + 10), wish: i === 4 ? '暖かい光 🐸🎄' : `Wish ${i}`,
    origin: i % 2 ? 'purchase' : 'free',
  }));
  const state = {
    SLOT_COUNT: 10000, wishCount: 12n, ornamentCount: 6n, deadline: 100n, settlementWindow: 100n,
    settlementEnd: 200n, launched: true, outcome: 0, refundsAvailable: false,
    failureRule: 0, failureRuleConfigured: true, judgingPolicySha256: POLICY,
    judgingPolicyURI: 'ipfs://published-policy', slotData: [1, SLOT], judge: addr(3),
    owner: addr(1), pendingOwner: addr(0), feeBeneficiary: addr(2), treasury: 10007n,
    shares: Array(10).fill(1000),
  };
  let canonical = H0;
  let currentState = state;
  let shortPage = false;
  let calls = [];
  const client = {
    async getChainId() { return CHAIN; },
    async getBlockNumber() { return 101n; },
    async getBlock({ blockNumber }) {
      assert.equal(typeof blockNumber, 'bigint');
      return blockNumber === 100n
        ? { number: 100n, hash: canonical, timestamp: 120n }
        : { number: 101n, hash: H1, timestamp: 121n };
    },
    async request({ method, params }) {
      assert.equal(method, 'eth_call');
      const [tx, tag] = params;
      assert.equal(tx.to, CONTRACT);
      assert.equal(tag.requireCanonical, true);
      if (tag.blockHash === H0 && canonical !== H0) throw new Error('BLOCK_REORG');
      assert.ok(tag.blockHash === H0 || tag.blockHash === H1);
      const { functionName, args } = decodeFunctionData({ abi: ABI, data: tx.data });
      calls.push({ functionName, args, blockHash: tag.blockHash });
      let result;
      if (functionName === 'wishesPage') {
        const [start, count] = args.map(Number);
        const page = entries.slice(start, start + count).map(({ author, wish }) => ({ author, wish }));
        result = shortPage && start === 5 ? page.slice(0, -1) : page;
      } else if (functionName === 'winnerSharesBps') result = (tag.blockHash === H1 ? currentState : state).shares[Number(args[0])];
      else result = (tag.blockHash === H1 ? currentState : state)[functionName];
      assert.notEqual(result, undefined, functionName);
      return encodeFunctionResult({ abi: ABI, functionName, result });
    },
  };
  return {
    client, entries, state, calls: () => calls,
    changeCurrent: fn => { currentState = clone(state); fn(currentState); },
    reorg: () => { canonical = H1; }, shortPage: () => { shortPage = true; },
  };
}

function proposal(snapshot) {
  const shares = snapshot.commitments.winnerSharesBps;
  const treasury = BigInt(snapshot.finance.treasuryWei);
  const last = shares.findLastIndex(v => v > 0);
  let remaining = treasury;
  const winners = shares.map((share, i) => {
    const prize = i === last ? remaining : treasury * BigInt(share) / 10000n;
    remaining -= prize;
    return { wishId: String(i), author: snapshot.entries[i].author, prizeWei: String(prize) };
  });
  return {
    format: RESULT_FORMAT, source: clone(snapshot.source),
    block: { number: snapshot.block.number, hash: snapshot.block.hash },
    snapshotDigest: snapshot.digest, policySha256: snapshot.commitments.judgingPolicySha256,
    judge: snapshot.commitments.judge, winnerSharesBps: clone(shares), winners,
  };
}

const opts = { chainId: CHAIN, contract: CONTRACT };
async function setup() {
  const f = fixture();
  const snapshot = await exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5, confirmations: 1 });
  return { ...f, snapshot, result: proposal(snapshot) };
}
const codes = report => report.problems.map(p => p.code);

test('valid: pinned two-plus pages, multibyte bytes, equal entrant view, exact last-positive rounding', async () => {
  const { client, calls, entries, snapshot, result } = await setup();
  assert.ok(entries.some(e => e.origin === 'free'));
  assert.ok(entries.some(e => e.origin === 'purchase'));
  assert.deepEqual(snapshot.pagination.pages.map(p => p.returned), [5, 5, 2]);
  assert.equal(snapshot.entries[4].wishBytes, `0x${Buffer.from('暖かい光 🐸🎄').toString('hex')}`);
  assert.equal(snapshot.entries[4].id, '4');
  assert.equal(snapshot.counts.eligibleCount, '12');
  assert.deepEqual(judgingView(snapshot).entries.map(e => Object.keys(e)), Array.from({ length: 12 }, () => ['wishId', 'author', 'wishBytes', 'wishText']));
  assert.equal(JSON.stringify(judgingView(snapshot)).includes('origin'), false);
  assert.ok(calls().every(call => call.blockHash === H0));
  assert.equal(result.winners[0].prizeWei, '1000');
  assert.equal(result.winners[9].prizeWei, '1007');
  const report = await validateResult(client, opts, snapshot, result);
  assert.equal(report.settlementReady, true, JSON.stringify(report.problems));
  assert.deepEqual(report.settleArgs.wishIds, Array.from({ length: 10 }, (_, i) => String(i)));
  assert.equal(report.unsigned, true);
});

test('page shortfall aborts export', async () => {
  const f = fixture(); f.shortPage();
  await assert.rejects(exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 }), /INCOMPLETE_PAGE: start 5/);
});

test('validation reports incomplete onchain pagination after the bound export', async () => {
  const f = await setup(); f.shortPage();
  const report = await validateResult(f.client, opts, f.snapshot, f.result);
  assert.ok(codes(report).includes('INCOMPLETE_PAGINATION'));
  assert.equal(report.settlementReady, false);
});

test('export rejects repeated authors across free and purchased pages', async () => {
  const f = fixture(); f.entries[7].author = f.entries[0].author;
  await assert.rejects(exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 }), /DUPLICATE_AUTHOR/);
});

test('original arbitrary wish bytes survive ABI decoding', () => {
  const encoded = encodeFunctionResult({ abi: ABI, functionName: 'wishesPage', result: [{ author: addr(10), wish: 'A' }] });
  const pos = encoded.lastIndexOf('41');
  const damagedUtf8 = `${encoded.slice(0, pos)}ff${encoded.slice(pos + 2)}`;
  assert.deepEqual(decodeWishPage(damagedUtf8), [{ author: addr(10), wishBytes: '0xff' }]);
});

test('replaced canonical block aborts the export', async () => {
  const f = fixture();
  const original = f.client.request;
  f.client.request = async arg => {
    const answer = await original(arg);
    const { functionName } = decodeFunctionData({ abi: ABI, data: arg.params[0].data });
    if (functionName === 'wishesPage') f.reorg();
    return answer;
  };
  await assert.rejects(exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 }), /BLOCK_REORG/);
});

test('validation reports a replaced snapshot block', async () => {
  const f = await setup(); f.reorg();
  const report = await validateResult(f.client, opts, f.snapshot, f.result);
  assert.ok(codes(report).includes('BLOCK_REORG'));
  assert.equal(report.settlementReady, false);
});

for (const [name, mutate, reason] of [
  ['duplicate winner ID', p => { p.winners[1].wishId = '0'; p.winners[1].author = p.winners[0].author; }, 'DUPLICATE_WINNER'],
  ['missing winner row', p => { p.winners.pop(); }, 'WINNER_COUNT'],
  ['out of range ID', p => { p.winners[0].wishId = '12'; }, 'WINNER_RANGE'],
  ['wrong author', p => { p.winners[0].author = addr(99); }, 'WINNER_AUTHOR'],
  ['wrong prize', p => { p.winners[9].prizeWei = '1006'; }, 'PRIZE_AMOUNT'],
  ['wrong policy', p => { p.policySha256 = SLOT; }, 'RESULT_POLICY'],
  ['wrong judge', p => { p.judge = addr(99); }, 'RESULT_JUDGE'],
  ['wrong shares', p => { p.winnerSharesBps[0] = 900; }, 'RESULT_SHARES'],
  ['wrong chain', p => { p.source.chainId = 1; }, 'RESULT_SOURCE'],
  ['wrong contract', p => { p.source.contract = addr(99); }, 'RESULT_SOURCE'],
  ['wrong block hash', p => { p.block.hash = H1; }, 'RESULT_BLOCK'],
  ['wrong digest', p => { p.snapshotDigest = H1; }, 'RESULT_DIGEST'],
]) {
  test(`rejects ${name}: ${reason}`, async () => {
    const { client, snapshot, result } = await setup();
    mutate(result);
    const report = await validateResult(client, opts, snapshot, result);
    assert.equal(report.settlementReady, false);
    assert.ok(codes(report).includes(reason), JSON.stringify(report.problems));
  });
}

test('rejects a self-consistent substituted wish snapshot after onchain reread', async () => {
  const { client, snapshot, result } = await setup();
  snapshot.entries[0].wishBytes = '0x41';
  snapshot.digest = digestSnapshot(snapshot);
  result.snapshotDigest = snapshot.digest;
  const report = await validateResult(client, opts, snapshot, result);
  assert.ok(codes(report).includes('ONCHAIN_SNAPSHOT_MISMATCH'));
});

test('rejects incomplete pagination and missing original IDs', async () => {
  const { client, snapshot, result } = await setup();
  snapshot.pagination.pages.pop();
  snapshot.entries.splice(5, 1);
  snapshot.digest = digestSnapshot(snapshot); result.snapshotDigest = snapshot.digest;
  const report = await validateResult(client, opts, snapshot, result);
  assert.ok(codes(report).includes('INCOMPLETE_PAGINATION'));
  assert.ok(codes(report).includes('SNAPSHOT_ENTRY'));
});

test('malformed page manifest and terms produce a rejection report', async () => {
  const { client, snapshot, result } = await setup();
  snapshot.pagination.pages[1] = null;
  snapshot.commitments.judge = null;
  snapshot.digest = digestSnapshot(snapshot); result.snapshotDigest = snapshot.digest;
  const report = await validateResult(client, opts, snapshot, result);
  assert.ok(codes(report).includes('INCOMPLETE_PAGINATION'));
  assert.ok(codes(report).includes('SNAPSHOT_COMMITMENTS'));
});

test('refuses pre-cutoff, unset terms, refunding, timeout and changed treasury', async () => {
  for (const [name, change, reason] of [
    ['before cutoff', f => { f.state.deadline = 130n; f.state.settlementEnd = 230n; }, 'SNAPSHOT_BEFORE_CUTOFF'],
    ['unset policy', f => { f.state.judgingPolicySha256 = `0x${'0'.repeat(64)}`; }, 'TERMS_UNSET'],
    ['unlaunched', f => { f.state.launched = false; }, 'TERMS_UNSET'],
    ['refunding', f => { f.state.outcome = 2; f.state.refundsAvailable = true; }, 'OUTCOME_CLOSED'],
    ['timeout', f => { f.state.settlementEnd = 121n; f.state.settlementWindow = 21n; }, 'TIMING_OR_OUTCOME'],
    ['treasury changed', f => { f.changeCurrent(s => { s.treasury = 10008n; }); }, 'STATE_CHANGED'],
  ]) {
    const f = fixture();
    if (name === 'treasury changed') {
      const snap = await exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 });
      const p = proposal(snap);
      change(f);
      const report = await validateResult(f.client, opts, snap, p);
      assert.ok(codes(report).includes(reason), name);
      continue;
    }
    change(f);
    const snap = await exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 });
    const report = await validateResult(f.client, opts, snap, proposal(snap));
    assert.ok(codes(report).includes(reason), `${name}: ${JSON.stringify(report.problems)}`);
  }
});

test('rejects changed current policy, judge, shares and outcome after an otherwise valid snapshot', async () => {
  for (const [change, reason] of [
    [s => { s.judgingPolicySha256 = SLOT; }, 'STATE_CHANGED'],
    [s => { s.judge = addr(99); }, 'STATE_CHANGED'],
    [s => { s.shares = [10000, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }, 'STATE_CHANGED'],
    [s => { s.outcome = 2; s.refundsAvailable = true; }, 'TIMING_OR_OUTCOME'],
  ]) {
    const f = await setup();
    f.changeCurrent(change);
    const report = await validateResult(f.client, opts, f.snapshot, f.result);
    assert.ok(codes(report).includes(reason), JSON.stringify(report.problems));
    assert.equal(report.settlementReady, false);
  }
});

test('rounding to a non-final last-positive index matches settle()', async () => {
  const f = fixture();
  f.state.shares = [3333, 0, 6667, 0, 0, 0, 0, 0, 0, 0];
  f.state.treasury = 1n;
  const snapshot = await exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 });
  const p = proposal(snapshot);
  assert.deepEqual(p.winners.map(w => w.prizeWei), ['0', '0', '1', '0', '0', '0', '0', '0', '0', '0']);
  assert.equal((await validateResult(f.client, opts, snapshot, p)).settlementReady, true);
});

test('payout boundary: only first share positive gets all wei; zero-share rows receive zero', async () => {
  const f = fixture(); f.state.shares = [10000, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const snapshot = await exportSnapshot(f.client, { ...opts, blockNumber: 100n, pageSize: 5 });
  const p = proposal(snapshot);
  assert.deepEqual(p.winners.map(w => w.prizeWei), ['10007', '0', '0', '0', '0', '0', '0', '0', '0', '0']);
  assert.equal((await validateResult(f.client, opts, snapshot, p)).settlementReady, true);
});

test('snapshot digest and imported ABI are bound', async () => {
  const { snapshot } = await setup();
  assert.equal(snapshot.source.abiSha256, ABI_SHA256);
  assert.deepEqual(inspectSnapshot(snapshot), []);
  snapshot.entries[0].wishBytes = '0xdeadbeef';
  assert.ok(inspectSnapshot(snapshot).some(p => p.code === 'SNAPSHOT_DIGEST'));
});

test('CLI export and validate produce separate JSON files with an injected read-only mock client', async () => {
  const f = fixture();
  mkdirSync('test/scratch', { recursive: true });
  const dir = mkdtempSync('test/scratch/judging-cli-');
  const rpc = 'https://ethereum-sepolia-rpc.publicnode.com';
  const snapshotPath = `${dir}/snapshot.json`, resultPath = `${dir}/result.json`, reportPath = `${dir}/report.json`;
  const exported = await runCli(['export', '--rpc', rpc, '--chain', String(CHAIN), '--contract', CONTRACT, '--block', '100', '--page-size', '5', '--out', snapshotPath], f.client);
  assert.equal(exported.exitCode, 0);
  const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  assert.equal(snapshot.entries.length, 12);
  assert.equal(JSON.parse(readFileSync(`${snapshotPath}.view.json`, 'utf8')).entries.length, 12);
  writeFileSync(resultPath, JSON.stringify(proposal(snapshot)));
  const validated = await runCli(['validate', '--rpc', rpc, '--chain', String(CHAIN), '--contract', CONTRACT, '--snapshot', snapshotPath, '--result', resultPath, '--report', reportPath], f.client);
  assert.equal(validated.exitCode, 0);
  assert.equal(JSON.parse(readFileSync(reportPath, 'utf8')).settlementReady, true);
  const bad = proposal(snapshot);
  bad.winners[1].wishId = bad.winners[0].wishId;
  bad.winners[1].author = bad.winners[0].author;
  const badResultPath = `${dir}/result-invalid.json`, badReportPath = `${dir}/report-invalid.json`;
  writeFileSync(badResultPath, JSON.stringify(bad));
  const rejected = await runCli(['validate', '--rpc', rpc, '--chain', String(CHAIN), '--contract', CONTRACT, '--snapshot', snapshotPath, '--result', badResultPath, '--report', badReportPath], f.client);
  assert.equal(rejected.exitCode, 2);
  assert.ok(codes(JSON.parse(readFileSync(badReportPath, 'utf8'))).includes('DUPLICATE_WINNER'));
  assert.ok(f.calls().some(call => call.functionName === 'wishesPage'));
});
