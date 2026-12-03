const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Credential Issuance - Student 1", function () {
    let registry;
    let admin;
    let issuer;
    let dataHash;
    let ipfsCID;
    let expiresAt;

    beforeEach(async function () {
        [admin, issuer] = await ethers.getSigners();

        const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");

        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();

        await registry.connect(admin).addIssuer(issuer.address);

        dataHash = ethers.id("Sample Academic Credential");
        ipfsCID = "test-credential-cid";
        expiresAt = (await time.latest()) + 3600;
    });

    it("Should issue a credential successfully", async function () {
        await expect(
            registry.connect(issuer).issueCredential(
                1,
                dataHash,
                ipfsCID,
                expiresAt
            )
        ).to.emit(registry, "CredentialIssued")
            .withArgs(1, issuer.address, dataHash);

        const credential = await registry.credentials(1);

        expect(credential.dataHash).to.equal(dataHash);
        expect(credential.ipfsCID).to.equal(ipfsCID);
        expect(credential.issuer).to.equal(issuer.address);
        expect(credential.expiresAt).to.equal(expiresAt);
        expect(credential.status).to.equal(0);
    });

    it("Should reject duplicate credential IDs", async function () {
        await registry.connect(issuer).issueCredential(
            1,
            dataHash,
            ipfsCID,
            expiresAt
        );

        await expect(
            registry.connect(issuer).issueCredential(
                1,
                dataHash,
                ipfsCID,
                expiresAt
            )
        ).to.be.revertedWith("Credential already exists");
    });

    it("Should reject a zero data hash", async function () {
        await expect(
            registry.connect(issuer).issueCredential(
                1,
                ethers.ZeroHash,
                ipfsCID,
                expiresAt
            )
        ).to.be.revertedWith("Invalid hash");
    });

});