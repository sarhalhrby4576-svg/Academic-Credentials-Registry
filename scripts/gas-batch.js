const { ethers } = require("hardhat");
async function main() {
  const [admin, issuer] = await ethers.getSigners();
  const R = await ethers.getContractFactory("CredentialRegistry");
  const r = await R.deploy(admin.address); await r.connect(admin).addIssuer(issuer.address);
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  let next = 1;
  const batch = (n, cidLen) => { const ids = Array.from({ length: n }, () => next++);
    return [ids, ids.map(i => ethers.id("h" + i)), ids.map(i => ("bafy" + i).padEnd(cidLen, "x")), ids.map(() => now + 1e6)]; };
  const rows = [];
  for (const cidLen of [46, 59]) { // CIDv0 = 46 chars, CIDv1 base32 = 59 chars
    const one = batch(1, cidLen);
    const g1 = (await (await r.connect(issuer).issueCredential(one[0][0], one[1][0], one[2][0], one[3][0])).wait()).gasUsed;
    rows.push({ cidLen, size: "single issueCredential", gas: Number(g1), perItem: Number(g1) });
    for (const n of [1, 10, 25, 50]) {
      const g = (await (await r.connect(issuer).batchIssue(...batch(n, cidLen))).wait()).gasUsed;
      rows.push({ cidLen, size: n, gas: Number(g), perItem: Math.round(Number(g) / n) });
    }
  }
  console.table(rows);
}
main().catch(e => { console.error(e); process.exit(1); });
