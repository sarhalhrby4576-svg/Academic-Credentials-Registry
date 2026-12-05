const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Access Control - Student 2", function () {
    let registry;
    let admin, issuer, outsider;
    let dataHash;
    let expiresAt;

    beforeEach(async function () {
        [admin, issuer, outsider] = await ethers.getSigners();

        const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");
        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();

        dataHash = ethers.id("Sample");
        expiresAt = (await time.latest()) + 3600;
    });

    it("Should reject addIssuer from a non-admin", async function () {
        await expect(
            registry.connect(outsider).addIssuer(issuer.address)
        ).to.be.revertedWithCustomError(
            registry,
            "AccessControlUnauthorizedAccount"
        );
    });

    it("Should reject issuing from a non-issuer", async function () {
        await expect(
            registry.connect(outsider).issueCredential(1, dataHash, "cid", expiresAt)
        ).to.be.revertedWithCustomError(registry, "NotAnIssuer")
            .withArgs(outsider.address);
    });

    it("Should reject issuing from a suspended issuer", async function () {
        await registry.connect(admin).addIssuer(issuer.address);
        await registry.connect(admin).setIssuerSuspended(issuer.address, true);

        await expect(
            registry.connect(issuer).issueCredential(1, dataHash, "cid", expiresAt)
        ).to.be.revertedWithCustomError(registry, "IssuerSuspended")
            .withArgs(issuer.address);
    });

        it("Should let the admin add an issuer", async function () {
        await expect(
            registry.connect(admin).addIssuer(issuer.address)
        ).to.emit(registry, "IssuerAdded")
            .withArgs(issuer.address, admin.address);

        const ISSUER_ROLE = await registry.ISSUER_ROLE();
        expect(await registry.hasRole(ISSUER_ROLE, issuer.address)).to.equal(true);
    });

    it("Should let the admin remove an issuer", async function () {
        await registry.connect(admin).addIssuer(issuer.address);

        await expect(
            registry.connect(admin).removeIssuer(issuer.address)
        ).to.emit(registry, "IssuerRemoved")
            .withArgs(issuer.address, admin.address);

        const ISSUER_ROLE = await registry.ISSUER_ROLE();
        expect(await registry.hasRole(ISSUER_ROLE, issuer.address)).to.equal(false);
    });

        it("Should block grantRole for the issuer role", async function () {
        const ISSUER_ROLE = await registry.ISSUER_ROLE();

        await expect(
            registry.connect(admin).grantRole(ISSUER_ROLE, issuer.address)
        ).to.be.revertedWithCustomError(registry, "UseIssuerFunctions");
    });

    it("Should block revokeRole for the issuer role", async function () {
        const ISSUER_ROLE = await registry.ISSUER_ROLE();
        await registry.connect(admin).addIssuer(issuer.address);

        await expect(
            registry.connect(admin).revokeRole(ISSUER_ROLE, issuer.address)
        ).to.be.revertedWithCustomError(registry, "UseIssuerFunctions");
    });

    it("Should clear suspension when an issuer is removed", async function () {
        await registry.connect(admin).addIssuer(issuer.address);
        await registry.connect(admin).setIssuerSuspended(issuer.address, true);
        await registry.connect(admin).removeIssuer(issuer.address);

        expect(await registry.suspendedIssuers(issuer.address)).to.equal(false);
    });
});