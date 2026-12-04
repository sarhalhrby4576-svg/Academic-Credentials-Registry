const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Revocation & Status - Student 4", function () {
    let registry;
    let admin;
    let issuer;
    let other;
    let dataHash;

    const credentialId = 1;
    const ACTIVE = 0n;
    const REVOKED = 1n;
    const REINSTATED = 2n;

    beforeEach(async function () {
        [admin, issuer, other] = await ethers.getSigners();

        const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");
        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();

        await registry.connect(admin).addIssuer(issuer.address);
        await registry.connect(admin).addIssuer(other.address);

        dataHash = ethers.id("Sample Academic Credential");
        const expiresAt = (await time.latest()) + 3600;

        await registry.connect(issuer).issueCredential(
            credentialId,
            dataHash,
            "test-credential-cid",
            expiresAt
        );
    });

    it("Should revoke an active credential and emit CredentialRevoked", async function () {
        const reason = "Issued in error";

        await expect(
            registry.connect(issuer).revokeCredential(credentialId, reason)
        ).to.emit(registry, "CredentialRevoked")
            .withArgs(credentialId, issuer.address, reason);

        const credential = await registry.getCredential(credentialId);
        expect(credential.status).to.equal(REVOKED);
        expect(await registry.verifyCredential(credentialId, dataHash)).to.equal(false);
    });

    it("Should reject revocation by a different issuer", async function () {
        await expect(
            registry.connect(other).revokeCredential(credentialId, "Issued in error")
        ).to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(credentialId, other.address);
    });

    it("Should reject revoking an already revoked credential", async function () {
        await registry.connect(issuer).revokeCredential(credentialId, "Issued in error");

        await expect(
            registry.connect(issuer).revokeCredential(credentialId, "Second attempt")
        ).to.be.revertedWithCustomError(registry, "InvalidTransition")
            .withArgs(REVOKED, REVOKED);
    });

    it("Should reinstate a revoked credential and emit CredentialReinstated", async function () {
        await registry.connect(issuer).revokeCredential(credentialId, "Issued in error");

        await expect(
            registry.connect(issuer).reinstateCredential(credentialId)
        ).to.emit(registry, "CredentialReinstated")
            .withArgs(credentialId, issuer.address);

        const credential = await registry.getCredential(credentialId);
        expect(credential.status).to.equal(REINSTATED);
        expect(await registry.verifyCredential(credentialId, dataHash)).to.equal(true);
    });

    it("Should reject reinstatement by a different issuer", async function () {
        await registry.connect(issuer).revokeCredential(credentialId, "Issued in error");

        await expect(
            registry.connect(other).reinstateCredential(credentialId)
        ).to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(credentialId, other.address);
    });

    it("Should reject reinstating an active credential", async function () {
        await expect(
            registry.connect(issuer).reinstateCredential(credentialId)
        ).to.be.revertedWithCustomError(registry, "InvalidTransition")
            .withArgs(ACTIVE, REINSTATED);
    });

    it("Should allow revoking a credential again after reinstatement", async function () {
        await registry.connect(issuer).revokeCredential(credentialId, "First revocation");
        await registry.connect(issuer).reinstateCredential(credentialId);
        await registry.connect(issuer).revokeCredential(credentialId, "Second revocation");

        const credential = await registry.getCredential(credentialId);
        expect(credential.status).to.equal(REVOKED);
    });

    it("Should reject revoking a nonexistent credential", async function () {
        const missingId = 999;

        await expect(
            registry.connect(issuer).revokeCredential(missingId, "Issued in error")
        ).to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(missingId, issuer.address);
    });
});