const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

// Audit tests for Student 7 (batchIssue). They close the gaps found by mutation testing
// and add a batch-vs-single equivalence check and a seeded random (fuzz) invariant test.
describe("Batch Issuance Audit - Student 7", function () {
  async function fixture() {
    const [admin, issuer] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.deploy(admin.address);
    const single = await Registry.deploy(admin.address);
    await registry.connect(admin).addIssuer(issuer.address);
    await single.connect(admin).addIssuer(issuer.address);
    return { registry, single, issuer };
  }

  function makeBatch(n, start, base) {
    const ids = Array.from({ length: n }, (_, i) => start + i);
    return {
      ids,
      hashes: ids.map((id) => ethers.id(`credential ${id}`)),
      cids: ids.map((id) => `cid-${id}`),
      expiries: ids.map((_, i) => base + 3600 + i * 86400), // every item has its own expiry
    };
  }

  it("Should accept a batch of exactly MAX_BATCH_SIZE credentials", async function () {
    const { registry, issuer } = await loadFixture(fixture);
    const max = Number(await registry.MAX_BATCH_SIZE());
    const b = makeBatch(max, 1, await time.latest());
    await expect(registry.connect(issuer).batchIssue(b.ids, b.hashes, b.cids, b.expiries))
      .to.emit(registry, "BatchIssued").withArgs(issuer.address, max);
    expect((await registry.getCredential(max)).issuer).to.equal(issuer.address);
  });

  it("Should store each item's own expiry and the block timestamp as issuedAt", async function () {
    const { registry, issuer } = await loadFixture(fixture);
    const b = makeBatch(3, 10, await time.latest());
    const tx = await registry.connect(issuer).batchIssue(b.ids, b.hashes, b.cids, b.expiries);
    const block = await ethers.provider.getBlock(tx.blockNumber);
    for (let i = 0; i < 3; i++) {
      const c = await registry.getCredential(b.ids[i]);
      expect(c.expiresAt).to.equal(BigInt(b.expiries[i]));
      expect(c.issuedAt).to.equal(BigInt(block.timestamp));
    }
    // item 0 expires first; items 1 and 2 must still verify afterwards
    await time.increaseTo(b.expiries[0]);
    expect(await registry.verifyCredential(b.ids[0], b.hashes[0])).to.equal(false);
    expect(await registry.verifyCredential(b.ids[1], b.hashes[1])).to.equal(true);
  });

  it("Should reject an item whose expiry equals the block timestamp", async function () {
    const { registry, issuer } = await loadFixture(fixture);
    const ts = (await time.latest()) + 100;
    await time.setNextBlockTimestamp(ts);
    await expect(
      registry.connect(issuer).batchIssue([5], [ethers.id("x")], ["cid"], [ts])
    ).to.be.revertedWith("Invalid expiry date");
  });

  it("Should reject an invalid item in the middle of a batch and store nothing", async function () {
    const { registry, issuer } = await loadFixture(fixture);
    const b = makeBatch(3, 20, await time.latest());
    const bad = [
      [{ ids: [20, 0, 22] }, "Invalid credential ID"],
      [{ cids: ["cid-20", "", "cid-22"] }, "Empty IPFS CID"],
      [{ expiries: [b.expiries[0], 1, b.expiries[2]] }, "Invalid expiry date"],
    ];
    for (const [patch, msg] of bad) {
      const x = { ...b, ...patch };
      await expect(registry.connect(issuer).batchIssue(x.ids, x.hashes, x.cids, x.expiries))
        .to.be.revertedWith(msg);
      await expect(registry.getCredential(20)).to.be.revertedWithCustomError(registry, "CredentialNotFound");
    }
  });

  it("Should produce the same state and events as N single issuances", async function () {
    const { registry, single, issuer } = await loadFixture(fixture);
    const b = makeBatch(5, 40, await time.latest());
    const tx = await registry.connect(issuer).batchIssue(b.ids, b.hashes, b.cids, b.expiries);
    const rc = await tx.wait();
    const batchLogs = rc.logs.map((l) => registry.interface.parseLog(l)).filter((e) => e.name === "CredentialIssued");
    expect(batchLogs.map((e) => [e.args.id, e.args.issuer, e.args.dataHash])).to.deep.equal(
      b.ids.map((id, i) => [BigInt(id), issuer.address, b.hashes[i]])
    );
    for (let i = 0; i < 5; i++) {
      await single.connect(issuer).issueCredential(b.ids[i], b.hashes[i], b.cids[i], b.expiries[i]);
      const a = await registry.getCredential(b.ids[i]);
      const s = await single.getCredential(b.ids[i]);
      expect([a.dataHash, a.ipfsCID, a.issuer, a.expiresAt, a.status])
        .to.deep.equal([s.dataHash, s.ipfsCID, s.issuer, s.expiresAt, s.status]);
    }
  });

  it("Fuzz: random batches keep IDs unique and failed batches change nothing", async function () {
    this.timeout(120000);
    const { registry, issuer } = await loadFixture(fixture);
    let seed = 433;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const issued = new Map(); // id -> hash (model of the contract)
    const now = await time.latest();
    for (let round = 0; round < 60; round++) {
      const n = 1 + rnd(8);
      const ids = Array.from({ length: n }, () => 1 + rnd(40)); // small ID space -> many duplicates
      const hashes = ids.map((id) => (rnd(15) === 0 ? ethers.ZeroHash : ethers.id(`h${id}-${round}`)));
      const cids = ids.map(() => (rnd(15) === 0 ? "" : "cid"));
      const expiries = ids.map(() => now + 1_000_000 + rnd(1000));
      const shouldPass = new Set(ids).size === n && ids.every((id) => !issued.has(id))
        && hashes.every((h) => h !== ethers.ZeroHash) && cids.every((c) => c !== "");
      const call = registry.connect(issuer).batchIssue(ids, hashes, cids, expiries);
      if (shouldPass) {
        await expect(call).to.emit(registry, "BatchIssued").withArgs(issuer.address, n);
        ids.forEach((id, i) => issued.set(id, hashes[i]));
      } else {
        await expect(call).to.be.reverted;
      }
      // invariant: on-chain state equals the model after every round
      for (let id = 1; id <= 40; id++) {
        const c = await registry.credentials(id);
        if (issued.has(id)) expect(c.dataHash).to.equal(issued.get(id));
        else expect(c.issuer).to.equal(ethers.ZeroAddress);
      }
    }
  });
});
