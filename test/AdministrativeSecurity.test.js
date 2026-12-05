
const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Administrative Security - Student 6", function () {
    let registry;
    let admin, outsider, newAdmin;

    beforeEach(async function () {
        [admin, outsider, newAdmin] = await ethers.getSigners();

        const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");
        registry = await CredentialRegistry.deploy(admin.address);
        await registry.waitForDeployment();
    });

    // Test 1: Pause and Unpause Access Control
    it("Should allow only the admin to pause and unpause the contract", async function () {
        await expect(
            registry.connect(admin).pause()
        ).to.emit(registry, "Paused")
            .withArgs(admin.address);

        expect(await registry.paused()).to.equal(true);

        await expect(
            registry.connect(outsider).unpause()
        ).to.be.revertedWithCustomError(
            registry,
            "AccessControlUnauthorizedAccount"
        );

        await expect(
            registry.connect(admin).unpause()
        ).to.emit(registry, "Unpaused")
            .withArgs(admin.address);

        expect(await registry.paused()).to.equal(false);
    });

    // Test 2: Two-Step Admin Transfer
    it("Should transfer admin role only after the proposed admin accepts", async function () {
        await expect(
            registry.connect(admin).proposeAdmin(newAdmin.address)
        ).to.emit(registry, "AdminTransferProposed")
            .withArgs(admin.address, newAdmin.address);

        expect(await registry.pendingAdmin()).to.equal(newAdmin.address);

        await expect(
            registry.connect(outsider).acceptAdmin()
        ).to.be.revertedWithCustomError(registry, "NotPendingAdmin")
            .withArgs(outsider.address);

        await expect(
            registry.connect(newAdmin).acceptAdmin()
        ).to.emit(registry, "AdminTransferred")
            .withArgs(admin.address, newAdmin.address);

        const adminRole = await registry.DEFAULT_ADMIN_ROLE();

        expect(await registry.currentAdmin()).to.equal(newAdmin.address);
        expect(await registry.pendingAdmin()).to.equal(ethers.ZeroAddress);
        expect(await registry.hasRole(adminRole, newAdmin.address)).to.equal(true);
        expect(await registry.hasRole(adminRole, admin.address)).to.equal(false);
    });

    // Test 3: Protect Admin Role and Validate Inputs
    it("Should prevent direct admin role changes and reject invalid admin transfers", async function () {
        const adminRole = await registry.DEFAULT_ADMIN_ROLE();

        await expect(
            registry.connect(admin).grantRole(adminRole, outsider.address)
        ).to.be.revertedWithCustomError(registry, "UseAdminTransferFunctions");

        await expect(
            registry.connect(admin).revokeRole(adminRole, admin.address)
        ).to.be.revertedWithCustomError(registry, "UseAdminTransferFunctions");

        await expect(
            registry.connect(admin).renounceRole(adminRole, admin.address)
        ).to.be.revertedWithCustomError(registry, "UseAdminTransferFunctions");

        await expect(
            registry.connect(admin).proposeAdmin(ethers.ZeroAddress)
        ).to.be.revertedWithCustomError(registry, "ZeroAddress");

        await expect(
            registry.connect(admin).proposeAdmin(admin.address)
        ).to.be.revertedWithCustomError(registry, "SameAdmin");

        await expect(
            registry.connect(admin).acceptAdmin()
        ).to.be.revertedWithCustomError(registry, "NoPendingAdmin");
    });
});
