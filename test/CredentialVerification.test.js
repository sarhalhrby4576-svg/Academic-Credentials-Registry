
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Credential Verification - Student 3", function () {
    let registry;
    let admin, issuer, outsider;
    let dataHash;
    let ipfsCID;
    let expiresAt;
    let issuedAt;

    beforeEach(async function () {
        [admin, issuer, outsider] = await ethers.getSigners();

        const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");

        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();

        await registry.connect(admin).addIssuer(issuer.address);

        dataHash = ethers.id("Sample Academic Credential");
        ipfsCID = "test-credential-cid";
        expiresAt = (await time.latest()) + 3600;

        const tx = await registry.connect(issuer).issueCredential(
            1,
            dataHash,
            ipfsCID,
            expiresAt
        );

        await tx.wait();
        issuedAt = await time.latest();
    });

    it("Should verify a valid credential", async function () {
        expect(
            await registry.connect(outsider).verifyCredential(1, dataHash)
        ).to.equal(true);
    });

    it("Should reject an incorrect data hash", async function () {
        const wrongHash = ethers.id("Modified Academic Credential");

        expect(
            await registry.verifyCredential(1, wrongHash)
        ).to.equal(false);
    });

    it("Should return false when verifying a nonexistent credential", async function () {
        expect(
            await registry.verifyCredential(999, dataHash)
        ).to.equal(false);
    });

    it("Should reject an expired credential", async function () {
        await time.increaseTo(expiresAt);

        expect(
            await registry.verifyCredential(1, dataHash)
        ).to.equal(false);
    });

    it("Should retrieve an existing credential", async function () {
        const credential = await registry.connect(outsider).getCredential(1);

        expect(credential.dataHash).to.equal(dataHash);
        expect(credential.ipfsCID).to.equal(ipfsCID);
        expect(credential.issuer).to.equal(issuer.address);
        expect(credential.issuedAt).to.equal(issuedAt);
        expect(credential.expiresAt).to.equal(expiresAt);
        expect(credential.status).to.equal(0);
    });

    it("Should reject retrieval of a nonexistent credential", async function () {
        await expect(
            registry.getCredential(999)
        ).to.be.revertedWithCustomError(registry, "CredentialNotFound")
            .withArgs(999);
    });

    
    it("Should return false when revoked and true when reinstated", async function () {
        await registry.connect(issuer).revokeCredential(1, "Issued by mistake");

        expect(
            await registry.verifyCredential(1, dataHash)
        ).to.equal(false);

        await registry.connect(issuer).reinstateCredential(1);

        expect(
            await registry.verifyCredential(1, dataHash)
        ).to.equal(true);
    });

});
