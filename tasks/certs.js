// Command-line tasks: npx hardhat <task> --network localhost
const fs = require("fs");
const path = require("path");
const { task } = require("hardhat/config");
const { hashCertificate, newSalt } = require("../lib/certificate");

const DEPLOYMENT = path.join(__dirname, "..", "web", "deployment.json");
const INSTITUTION = "Riverside Institute of Technology";

function loadRegistry(hre) {
  if (!fs.existsSync(DEPLOYMENT)) throw new Error("No deployment found. Run: npx hardhat cert:deploy --network localhost");
  const { address } = JSON.parse(fs.readFileSync(DEPLOYMENT, "utf8"));
  return hre.ethers.getContractAt("CertificateRegistry", address);
}

task("cert:deploy", "Deploy the registry and accredit the demo institution").setAction(async (_, hre) => {
  const [owner, institution] = await hre.ethers.getSigners();
  const registry = await hre.ethers.deployContract("CertificateRegistry", owner);
  await registry.waitForDeployment();
  await (await registry.addIssuer(institution.address, INSTITUTION)).wait();
  const { chainId } = await hre.ethers.provider.getNetwork();
  const info = { address: await registry.getAddress(), chainId: Number(chainId), institution: INSTITUTION, issuer: institution.address };
  fs.writeFileSync(DEPLOYMENT, JSON.stringify(info, null, 2) + "\n");
  console.log(`Registry deployed at ${info.address} (chain ${info.chainId})`);
  console.log(`Accredited: ${INSTITUTION} -> ${institution.address}`);
});

task("cert:issue", "Issue certificates for a class list")
  .addOptionalParam("input", "JSON list of graduates", "data/sample-class.json")
  .addOptionalParam("out", "Folder for the certificate files", "out/certificates")
  .setAction(async ({ input, out }, hre) => {
    const [, institution] = await hre.ethers.getSigners();
    const registry = (await loadRegistry(hre)).connect(institution);
    const name = await registry.issuerName(institution.address);
    const students = JSON.parse(fs.readFileSync(input, "utf8"));
    fs.mkdirSync(out, { recursive: true });

    const hashes = [];
    for (const [i, s] of students.entries()) {
      const cert = { certificateId: `${s.studentNumber}-${s.awardedOn.slice(0, 4)}-${i + 1}`, institution: name, ...s, salt: newSalt() };
      const certHash = hashCertificate(cert);
      hashes.push(certHash);
      fs.writeFileSync(path.join(out, `${cert.certificateId}.json`), JSON.stringify(cert, null, 2) + "\n");
      console.log(`${cert.certificateId}  ${cert.studentName.padEnd(16)} ${certHash}`);
    }
    const receipt = await (await registry.issueBatch(hashes)).wait();
    console.log(`\nIssued ${hashes.length} certificates in one transaction (gas used: ${receipt.gasUsed}).`);
    console.log(`Certificate files saved in ${out}/ - give each graduate their own file.`);
  });

task("cert:check", "Check a certificate file against the registry")
  .addPositionalParam("file", "Path to the certificate JSON")
  .setAction(async ({ file }, hre) => {
    const registry = await loadRegistry(hre);
    const cert = JSON.parse(fs.readFileSync(file, "utf8"));
    const certHash = hashCertificate(cert);
    const [valid, issuer, institution, issuedAt, revokedAt] = await registry.verify(certHash);
    const when = (t) => new Date(Number(t) * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
    console.log(`Certificate: ${cert.certificateId} (${cert.studentName}, ${cert.qualification})`);
    console.log(`Fingerprint: ${certHash}`);
    if (valid) console.log(`GENUINE - issued by ${institution} (${issuer}) on ${when(issuedAt)}`);
    else if (revokedAt > 0n) console.log(`REVOKED by ${institution} on ${when(revokedAt)}`);
    else console.log("NOT FOUND - this certificate was never issued, or its details were changed");
    process.exitCode = valid ? 0 : 1;
  });

task("cert:revoke", "Revoke a certificate (issuing institution only)")
  .addPositionalParam("file", "Path to the certificate JSON")
  .addOptionalParam("reason", "Why it is revoked", "Revoked by institution")
  .setAction(async ({ file, reason }, hre) => {
    const [, institution] = await hre.ethers.getSigners();
    const registry = (await loadRegistry(hre)).connect(institution);
    const cert = JSON.parse(fs.readFileSync(file, "utf8"));
    await (await registry.revoke(hashCertificate(cert), reason)).wait();
    console.log(`Revoked ${cert.certificateId}: ${reason}`);
  });
