const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

// Student 7 - extra tests written to close the gaps found by `npx hardhat coverage`.
describe("Coverage Gaps - Student 7", function () {
  async function fixture() {
    const [admin, issuer, other, outsider] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("CredentialRegistry");
    const registry = await Registry.deploy(admin.address);
    await registry.waitForDeployment();
    await registry.connect(admin).addIssuer(issuer.address);
    await registry.connect(admin).addIssuer(other.address);

    const dataHash = ethers.id("credential");
    const expiresAt = (await time.latest()) + 3600;
    await registry.connect(issuer).issueCredential(1, dataHash, "cid-1", expiresAt);

    return { registry, admin, issuer, other, outsider, dataHash, expiresAt };
  }

  describe("Constructor and issuer management", function () {
    it("Should reject deployment with a zero admin address", async function () {
      const Registry = await ethers.getContractFactory("CredentialRegistry");
      await expect(Registry.deploy(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(Registry, "ZeroAddress");
    });

    it("Should reject adding a zero address or an existing issuer", async function () {
      const { registry, admin, issuer } = await loadFixture(fixture);
      await expect(registry.connect(admin).addIssuer(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(registry.connect(admin).addIssuer(issuer.address))
        .to.be.revertedWithCustomError(registry, "AlreadyIssuer").withArgs(issuer.address);
    });

    it("Should reject removing or suspending an account that is not an issuer", async function () {
      const { registry, admin, outsider } = await loadFixture(fixture);
      await expect(registry.connect(admin).removeIssuer(outsider.address))
        .to.be.revertedWithCustomError(registry, "NotAnIssuer").withArgs(outsider.address);
      await expect(registry.connect(admin).setIssuerSuspended(outsider.address, true))
        .to.be.revertedWithCustomError(registry, "NotAnIssuer").withArgs(outsider.address);
    });

    it("Should reject admin-only functions from a non-admin", async function () {
      const { registry, issuer, outsider } = await loadFixture(fixture);
      const err = "AccessControlUnauthorizedAccount";
      await expect(registry.connect(outsider).removeIssuer(issuer.address)).to.be.revertedWithCustomError(registry, err);
      await expect(registry.connect(outsider).setIssuerSuspended(issuer.address, true)).to.be.revertedWithCustomError(registry, err);
      await expect(registry.connect(outsider).proposeAdmin(outsider.address)).to.be.revertedWithCustomError(registry, err);
      await expect(registry.connect(outsider).pause()).to.be.revertedWithCustomError(registry, err);
    });
  });

  describe("Issuance input validation and pause", function () {
    it("Should reject a zero ID, empty CID and past expiry", async function () {
      const { registry, issuer, dataHash, expiresAt } = await loadFixture(fixture);
      await expect(registry.connect(issuer).issueCredential(0, dataHash, "cid", expiresAt))
        .to.be.revertedWith("Invalid credential ID");
      await expect(registry.connect(issuer).issueCredential(2, dataHash, "", expiresAt))
        .to.be.revertedWith("Empty IPFS CID");
      await expect(registry.connect(issuer).issueCredential(2, dataHash, "cid", await time.latest()))
        .to.be.revertedWith("Invalid expiry date");
    });

    it("Should block single and batch issuance while paused", async function () {
      const { registry, admin, issuer, dataHash, expiresAt } = await loadFixture(fixture);
      await registry.connect(admin).pause();
      await expect(registry.connect(issuer).issueCredential(2, dataHash, "cid", expiresAt))
        .to.be.revertedWithCustomError(registry, "EnforcedPause");
      await expect(registry.connect(issuer).batchIssue([2], [dataHash], ["cid"], [expiresAt]))
        .to.be.revertedWithCustomError(registry, "EnforcedPause");
    });

    it("Should reject batch issuance from a non-issuer or a suspended issuer", async function () {
      const { registry, admin, issuer, outsider, dataHash, expiresAt } = await loadFixture(fixture);
      await expect(registry.connect(outsider).batchIssue([2], [dataHash], ["cid"], [expiresAt]))
        .to.be.revertedWithCustomError(registry, "NotAnIssuer").withArgs(outsider.address);
      await registry.connect(admin).setIssuerSuspended(issuer.address, true);
      await expect(registry.connect(issuer).batchIssue([2], [dataHash], ["cid"], [expiresAt]))
        .to.be.revertedWithCustomError(registry, "IssuerSuspended").withArgs(issuer.address);
    });

    it("Should reject a batch whose CID or expiry array has a different length", async function () {
      const { registry, issuer, dataHash, expiresAt } = await loadFixture(fixture);
      await expect(registry.connect(issuer).batchIssue([2], [dataHash], [], [expiresAt]))
        .to.be.revertedWithCustomError(registry, "BatchLengthMismatch");
      await expect(registry.connect(issuer).batchIssue([2], [dataHash], ["cid"], []))
        .to.be.revertedWithCustomError(registry, "BatchLengthMismatch");
    });
  });

  describe("Status changes by inactive issuers", function () {
    it("Should block revoke and reinstate when the issuer is suspended", async function () {
      const { registry, admin, issuer } = await loadFixture(fixture);
      await registry.connect(admin).setIssuerSuspended(issuer.address, true);
      await expect(registry.connect(issuer).revokeCredential(1, "x"))
        .to.be.revertedWithCustomError(registry, "IssuerSuspended");
      await expect(registry.connect(issuer).reinstateCredential(1))
        .to.be.revertedWithCustomError(registry, "IssuerSuspended");
    });
  });

  describe("Renewal edge cases", function () {
    it("Should reject renewing a nonexistent credential or another issuer's credential", async function () {
      const { registry, issuer, other, expiresAt } = await loadFixture(fixture);
      await expect(registry.connect(issuer).renewCredential(999, expiresAt + 10))
        .to.be.revertedWithCustomError(registry, "CredentialNotFound").withArgs(999);
      await expect(registry.connect(other).renewCredential(1, expiresAt + 10))
        .to.be.revertedWithCustomError(registry, "NotCredentialIssuer").withArgs(1, other.address);
    });

    it("Should reject renewing a revoked credential and allow renewing a reinstated one", async function () {
      const { registry, issuer, expiresAt } = await loadFixture(fixture);
      await registry.connect(issuer).revokeCredential(1, "x");
      await expect(registry.connect(issuer).renewCredential(1, expiresAt + 10))
        .to.be.revertedWith("Credential status does not allow renewal");
      await registry.connect(issuer).reinstateCredential(1);
      await expect(registry.connect(issuer).renewCredential(1, expiresAt + 10))
        .to.emit(registry, "CredentialRenewed");
    });

    it("Should reject a new expiry in the past and block renewal while paused or for non-issuers", async function () {
      const { registry, admin, issuer, outsider, expiresAt } = await loadFixture(fixture);
      await time.increaseTo(expiresAt + 100);
      await expect(registry.connect(issuer).renewCredential(1, expiresAt + 50))
        .to.be.revertedWith("Invalid expiry date");
      await expect(registry.connect(outsider).renewCredential(1, expiresAt + 500))
        .to.be.revertedWithCustomError(registry, "NotAnIssuer");
      await registry.connect(admin).pause();
      await expect(registry.connect(issuer).renewCredential(1, expiresAt + 500))
        .to.be.revertedWithCustomError(registry, "EnforcedPause");
    });
  });

  describe("Role overrides for roles other than issuer/admin", function () {
    it("Should let the admin grant, revoke and the holder renounce a custom role", async function () {
      const { registry, admin, outsider } = await loadFixture(fixture);
      const AUDITOR = ethers.id("AUDITOR_ROLE");
      await registry.connect(admin).grantRole(AUDITOR, outsider.address);
      expect(await registry.hasRole(AUDITOR, outsider.address)).to.equal(true);
      await registry.connect(admin).revokeRole(AUDITOR, outsider.address);
      expect(await registry.hasRole(AUDITOR, outsider.address)).to.equal(false);
      await registry.connect(admin).grantRole(AUDITOR, outsider.address);
      await registry.connect(outsider).renounceRole(AUDITOR, outsider.address);
      expect(await registry.hasRole(AUDITOR, outsider.address)).to.equal(false);
    });

    it("Should reject grantRole and revokeRole from a non-admin", async function () {
      const { registry, outsider } = await loadFixture(fixture);
      const AUDITOR = ethers.id("AUDITOR_ROLE");
      await expect(registry.connect(outsider).grantRole(AUDITOR, outsider.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      await expect(registry.connect(outsider).revokeRole(AUDITOR, outsider.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });
  });
});
