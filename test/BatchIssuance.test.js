const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Batch Issuance - Student 7", function () {
  async function batchFixture() {
    const [admin, issuer] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.deploy(admin.address);
    await registry.waitForDeployment();
    await registry.connect(admin).addIssuer(issuer.address);

    const expiresAt = (await time.latest()) + 3600;
    const ids = [101, 102, 103];
    const hashes = ids.map((id) => ethers.id(`Graduate credential ${id}`));
    const cids = ids.map((id) => `cid-${id}`);
    const expiries = ids.map(() => expiresAt);

    return { registry, issuer, ids, hashes, cids, expiries };
  }

  // Test 1: positive flow
  it("Should issue every credential in a valid batch and emit the events", async function () {
    const { registry, issuer, ids, hashes, cids, expiries } = await loadFixture(batchFixture);

    const tx = registry.connect(issuer).batchIssue(ids, hashes, cids, expiries);

    await expect(tx).to.emit(registry, "BatchIssued").withArgs(issuer.address, ids.length);
    for (let i = 0; i < ids.length; i++) {
      await expect(tx)
        .to.emit(registry, "CredentialIssued")
        .withArgs(ids[i], issuer.address, hashes[i]);
    }

    for (let i = 0; i < ids.length; i++) {
      const c = await registry.getCredential(ids[i]);
      expect(c.dataHash).to.equal(hashes[i]);
      expect(c.ipfsCID).to.equal(cids[i]);
      expect(c.issuer).to.equal(issuer.address);
      expect(c.status).to.equal(0n); // Active
      expect(await registry.verifyCredential(ids[i], hashes[i])).to.equal(true);
    }
  });

  // Test 2: batch shape validation
  it("Should reject an empty, oversized or mismatched batch", async function () {
    const { registry, issuer, ids, hashes, cids, expiries } = await loadFixture(batchFixture);

    await expect(
      registry.connect(issuer).batchIssue([], [], [], [])
    ).to.be.revertedWithCustomError(registry, "EmptyBatch");

    await expect(
      registry.connect(issuer).batchIssue(ids, hashes.slice(0, 2), cids, expiries)
    ).to.be.revertedWithCustomError(registry, "BatchLengthMismatch");

    const max = Number(await registry.MAX_BATCH_SIZE());
    const n = max + 1;
    const bigIds = Array.from({ length: n }, (_, i) => 1000 + i);
    await expect(
      registry.connect(issuer).batchIssue(
        bigIds,
        bigIds.map((id) => ethers.id(`c${id}`)),
        bigIds.map((id) => `cid-${id}`),
        bigIds.map(() => expiries[0])
      )
    ).to.be.revertedWithCustomError(registry, "BatchTooLarge").withArgs(n, max);
  });

  // Test 3: duplicate prevention and all-or-nothing behaviour
  it("Should reject duplicates in the batch or on-chain and revert the whole batch", async function () {
    const { registry, issuer, ids, hashes, cids, expiries } = await loadFixture(batchFixture);

    // Same ID twice inside one batch
    await expect(
      registry.connect(issuer).batchIssue(
        [201, 201],
        [hashes[0], hashes[1]],
        [cids[0], cids[1]],
        [expiries[0], expiries[1]]
      )
    ).to.be.revertedWith("Credential already exists");
    // Atomic: the first copy of 201 was rolled back too
    expect(await registry.verifyCredential(201, hashes[0])).to.equal(false);

    // ID that already exists on-chain
    await registry.connect(issuer).issueCredential(ids[1], hashes[1], cids[1], expiries[1]);
    await expect(
      registry.connect(issuer).batchIssue(ids, hashes, cids, expiries)
    ).to.be.revertedWith("Credential already exists");
    // ids[0] came before the duplicate, but it was rolled back as well
    expect(await registry.verifyCredential(ids[0], hashes[0])).to.equal(false);

    // An invalid item (zero hash) also rejects the batch
    await expect(
      registry.connect(issuer).batchIssue([301], [ethers.ZeroHash], ["cid-301"], [expiries[0]])
    ).to.be.revertedWith("Invalid hash");
  });
});
