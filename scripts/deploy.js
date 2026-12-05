const { ethers } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();

    const CredentialRegistry = await ethers.getContractFactory(
        "CredentialRegistry",
        deployer
    );

    const registry = await CredentialRegistry.deploy(deployer.address);
    await registry.waitForDeployment();

    console.log("Admin address:", deployer.address);
    console.log("CredentialRegistry deployed to:", await registry.getAddress());
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});