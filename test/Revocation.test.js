const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Revocation & Status - Student 4", function () {
    let registry, admin, issuer, other, dataHash;

    beforeEach(async function () {
        [admin, issuer, other] = await ethers.getSigners();
        const F = await ethers.getContractFactory("CredentialRegistry");
        registry = await F.deploy(admin.address);
        await registry.waitForDeployment();
        await registry.connect(admin).addIssuer(issuer.address);

        dataHash = ethers.id("Sample");
        const expiresAt = (await time.latest()) + 3600;
        await registry.connect(issuer).issueCredential(1, dataHash, "cid", expiresAt);
    });

    it("Should revoke an active credential and emit an event", async function () {
        await expect(registry.connect(issuer).revokeCredential(1, "Fraud"))
            .to.emit(registry, "CredentialRevoked")
            .withArgs(1, issuer.address, "Fraud");
        expect((await registry.credentials(1)).status).to.equal(1);
        expect(await registry.verifyCredential(1, dataHash)).to.equal(false);
    });

    it("Should reject revoke from a non-issuer of the credential", async function () {
        await expect(registry.connect(other).revokeCredential(1, "x"))
            .to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(1, other.address);
    });

    it("Should reject revoking an already revoked credential", async function () {
        await registry.connect(issuer).revokeCredential(1, "x");
        await expect(registry.connect(issuer).revokeCredential(1, "x"))
            .to.be.revertedWithCustomError(registry, "InvalidTransition")
            .withArgs(1, 1);
    });

    it("Should reinstate a revoked credential and emit an event", async function () {
        await registry.connect(issuer).revokeCredential(1, "x");
        await expect(registry.connect(issuer).reinstateCredential(1))
            .to.emit(registry, "CredentialReinstated")
            .withArgs(1, issuer.address);
        expect((await registry.credentials(1)).status).to.equal(2);
        expect(await registry.verifyCredential(1, dataHash)).to.equal(true);
    });

    it("Should reject reinstate from a non-issuer of the credential", async function () {
        await registry.connect(issuer).revokeCredential(1, "x");
        await expect(registry.connect(other).reinstateCredential(1))
            .to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(1, other.address);
    });

    it("Should reject reinstating an active credential", async function () {
        await expect(registry.connect(issuer).reinstateCredential(1))
            .to.be.revertedWithCustomError(registry, "InvalidTransition")
            .withArgs(0, 2);
    });

    it("Should allow revoking again after reinstatement", async function () {
        await registry.connect(issuer).revokeCredential(1, "x");
        await registry.connect(issuer).reinstateCredential(1);
        await registry.connect(issuer).revokeCredential(1, "again");
        expect((await registry.credentials(1)).status).to.equal(1);
    });

    it("Should reject revoking a nonexistent credential", async function () {
        await expect(registry.connect(issuer).revokeCredential(999, "x"))
            .to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(999, issuer.address);
    });
});