const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Expiration & Renewal - Student 5", function () {
    async function issueCredentialFixture() {
        const [admin, issuer] = await ethers.getSigners();
        const Registry = await ethers.getContractFactory(
            "CredentialRegistry",
            admin
        );
        const registry = await Registry.deploy(admin.address);

        await registry.addIssuer(issuer.address);

        const id = 1;
        const dataHash = ethers.id("test credential");
        const expiresAt = (await time.latest()) + 3600;

        await registry
            .connect(issuer)
            .issueCredential(id, dataHash, "test-ipfs-cid", expiresAt);

        return { registry, issuer, id, dataHash, expiresAt };
    }

    it("Should reject verification at the exact expiration time", async function () {
        const { registry, id, dataHash, expiresAt } =
            await loadFixture(issueCredentialFixture);

        expect(await registry.verifyCredential(id, dataHash)).to.equal(true);

        await time.increaseTo(expiresAt);

        expect(await registry.verifyCredential(id, dataHash)).to.equal(false);
    });

   it("Should extend credential validity and emit CredentialRenewed", async function () {
        const { registry, issuer, id, dataHash, expiresAt } =
            await loadFixture(issueCredentialFixture);
        const newExpiry = expiresAt + 3600;

        await expect(registry.connect(issuer).renewCredential(id, newExpiry))
            .to.emit(registry, "CredentialRenewed")
            .withArgs(id, expiresAt, newExpiry);

        const credential = await registry.getCredential(id);
        expect(credential.expiresAt).to.equal(BigInt(newExpiry));

        await time.increaseTo(expiresAt + 1);

        expect(await registry.verifyCredential(id, dataHash)).to.equal(true);
    });

   it("Should reject renewal when the new expiry equals the current expiry", async function () {
        const { registry, issuer, id, expiresAt } =
            await loadFixture(issueCredentialFixture);

        await expect(
            registry.connect(issuer).renewCredential(id, expiresAt)
        ).to.be.revertedWith("New expiry must extend validity");
    });
});