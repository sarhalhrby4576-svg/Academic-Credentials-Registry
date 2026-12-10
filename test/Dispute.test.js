const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Dispute Management - Student 8", function () {
    let registry;
    let admin, issuer, otherIssuer, graduate, outsider;
    let dataHash, reasonHash, responseHash;
    let expiresAt;

    // DisputeStatus enum: None = 0, Open = 1, Resolved = 2, Rejected = 3
    const OPEN = 1n;
    const RESOLVED = 2n;
    const REJECTED = 3n;

    beforeEach(async function () {
        [admin, issuer, otherIssuer, graduate, outsider] =
            await ethers.getSigners();

        const CredentialRegistry =
            await ethers.getContractFactory("CredentialRegistry");
        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();

        await registry.connect(admin).addIssuer(issuer.address);
        await registry.connect(admin).addIssuer(otherIssuer.address);

        dataHash = ethers.id("Sample");
        reasonHash = ethers.id("Wrong graduation year");
        responseHash = ethers.id("Issuer response");
        expiresAt = (await time.latest()) + 3600;

        await registry
            .connect(issuer)
            .issueCredential(1, dataHash, "cid", expiresAt);
    });

    it("Should open a dispute, store it as Open and emit DisputeOpened", async function () {
        await expect(registry.connect(graduate).openDispute(1, reasonHash))
            .to.emit(registry, "DisputeOpened")
            .withArgs(1, graduate.address, reasonHash);

        const d = await registry.getDispute(1, graduate.address);
        expect(d.status).to.equal(OPEN);
        expect(d.reasonHash).to.equal(reasonHash);

        // A dispute is only a flag: the credential stays valid
        expect(await registry.verifyCredential(1, dataHash)).to.equal(true);
    });

    it("Should reject invalid dispute requests", async function () {
        // credential does not exist
        await expect(registry.connect(graduate).openDispute(99, reasonHash))
            .to.be.revertedWithCustomError(registry, "CredentialNotFound")
            .withArgs(99);

        // empty reason hash
        await expect(
            registry.connect(graduate).openDispute(1, ethers.ZeroHash)
        ).to.be.revertedWithCustomError(registry, "ZeroHash");

        // duplicate dispute from the same address
        await registry.connect(graduate).openDispute(1, reasonHash);
        await expect(registry.connect(graduate).openDispute(1, reasonHash))
            .to.be.revertedWithCustomError(registry, "DisputeAlreadyExists")
            .withArgs(1, graduate.address);

        // reading a dispute that was never opened
        await expect(registry.getDispute(1, outsider.address))
            .to.be.revertedWithCustomError(registry, "DisputeNotFound")
            .withArgs(1, outsider.address);

        // contract paused
        await registry.connect(admin).pause();
        await expect(
            registry.connect(outsider).openDispute(1, reasonHash)
        ).to.be.revertedWithCustomError(registry, "EnforcedPause");
    });

    it("Should let only the issuing college resolve or reject a dispute once", async function () {
        await registry.connect(graduate).openDispute(1, reasonHash);
        await registry.connect(outsider).openDispute(1, reasonHash);

        // caller is not an issuer
        await expect(
            registry
                .connect(outsider)
                .resolveDispute(1, graduate.address, true, responseHash)
        )
            .to.be.revertedWithCustomError(registry, "NotAnIssuer")
            .withArgs(outsider.address);

        // another college cannot answer this college's dispute
        await expect(
            registry
                .connect(otherIssuer)
                .resolveDispute(1, graduate.address, true, responseHash)
        )
            .to.be.revertedWithCustomError(registry, "NotCredentialIssuer")
            .withArgs(1, otherIssuer.address);

        // empty response hash
        await expect(
            registry
                .connect(issuer)
                .resolveDispute(1, graduate.address, true, ethers.ZeroHash)
        ).to.be.revertedWithCustomError(registry, "ZeroHash");

        // the issuing college accepts the dispute
        await expect(
            registry
                .connect(issuer)
                .resolveDispute(1, graduate.address, true, responseHash)
        )
            .to.emit(registry, "DisputeResolved")
            .withArgs(1, graduate.address, issuer.address, true, responseHash);

        let d = await registry.getDispute(1, graduate.address);
        expect(d.status).to.equal(RESOLVED);
        expect(d.responseHash).to.equal(responseHash);

        // the same dispute cannot be closed twice
        await expect(
            registry
                .connect(issuer)
                .resolveDispute(1, graduate.address, false, responseHash)
        )
            .to.be.revertedWithCustomError(registry, "InvalidDisputeState")
            .withArgs(1, graduate.address, RESOLVED);

        // the issuing college rejects the second dispute
        await registry
            .connect(issuer)
            .resolveDispute(1, outsider.address, false, responseHash);
        d = await registry.getDispute(1, outsider.address);
        expect(d.status).to.equal(REJECTED);

        // there is nothing to resolve for an address that never disputed
        await expect(
            registry
                .connect(issuer)
                .resolveDispute(1, otherIssuer.address, true, responseHash)
        ).to.be.revertedWithCustomError(registry, "InvalidDisputeState");
    });
});