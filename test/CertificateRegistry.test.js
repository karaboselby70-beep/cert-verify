const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { hashCertificate, newSalt } = require("../lib/certificate");

const cert = (overrides = {}) => ({
  certificateId: "RIT2023001-2026-1",
  studentName: "Thando Mokoena",
  studentNumber: "RIT2023001",
  qualification: "Diploma in Software Development",
  institution: "Riverside Institute of Technology",
  awardedOn: "2026-12-04",
  salt: "0x" + "ab".repeat(32),
  ...overrides,
});

async function deploy() {
  const [owner, institution, otherInstitution, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("CertificateRegistry");
  await registry.addIssuer(institution.address, "Riverside Institute of Technology");
  await registry.addIssuer(otherInstitution.address, "Northgate College");
  return { registry, owner, institution, otherInstitution, stranger };
}

describe("CertificateRegistry", function () {
  describe("accreditation", function () {
    it("only the owner can accredit institutions", async function () {
      const { registry, stranger } = await loadFixture(deploy);
      await expect(registry.connect(stranger).addIssuer(stranger.address, "Fake University"))
        .to.be.revertedWithCustomError(registry, "NotOwner");
    });

    it("rejects an empty name or the zero address", async function () {
      const { registry, stranger } = await loadFixture(deploy);
      await expect(registry.addIssuer(stranger.address, "")).to.be.revertedWithCustomError(registry, "EmptyName");
      await expect(registry.addIssuer(ethers.ZeroAddress, "X")).to.be.revertedWithCustomError(registry, "ZeroAddress");
    });

    it("emits IssuerAdded and stores the name", async function () {
      const { registry, stranger } = await loadFixture(deploy);
      await expect(registry.addIssuer(stranger.address, "Eastside TVET"))
        .to.emit(registry, "IssuerAdded").withArgs(stranger.address, "Eastside TVET");
      expect(await registry.issuerName(stranger.address)).to.equal("Eastside TVET");
    });

    it("can hand ownership to a new account", async function () {
      const { registry, owner, stranger } = await loadFixture(deploy);
      await registry.transferOwnership(stranger.address);
      await expect(registry.addIssuer(owner.address, "X")).to.be.revertedWithCustomError(registry, "NotOwner");
      await registry.connect(stranger).addIssuer(owner.address, "X");
    });
  });

  describe("issuing", function () {
    it("an accredited institution issues and anyone can verify", async function () {
      const { registry, institution, stranger } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await expect(registry.connect(institution).issue(h))
        .to.emit(registry, "CertificateIssued").withArgs(h, institution.address);

      const [valid, issuer, name, issuedAt, revokedAt] = await registry.connect(stranger).verify(h);
      expect(valid).to.equal(true);
      expect(issuer).to.equal(institution.address);
      expect(name).to.equal("Riverside Institute of Technology");
      expect(issuedAt).to.equal(await time.latest());
      expect(revokedAt).to.equal(0n);
    });

    it("someone who isn't accredited can't issue", async function () {
      const { registry, stranger } = await loadFixture(deploy);
      await expect(registry.connect(stranger).issue(hashCertificate(cert())))
        .to.be.revertedWithCustomError(registry, "NotAccredited");
    });

    it("the same certificate can't be issued twice", async function () {
      const { registry, institution, otherInstitution } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await registry.connect(institution).issue(h);
      await expect(registry.connect(otherInstitution).issue(h))
        .to.be.revertedWithCustomError(registry, "AlreadyIssued").withArgs(h);
    });

    it("issues a whole class in one transaction", async function () {
      const { registry, institution } = await loadFixture(deploy);
      const hashes = Array.from({ length: 25 }, (_, i) =>
        hashCertificate(cert({ studentNumber: `RIT20230${String(i).padStart(2, "0")}`, salt: newSalt() })));
      await registry.connect(institution).issueBatch(hashes);
      for (const h of hashes) expect((await registry.verify(h)).valid).to.equal(true);
    });

    it("a removed institution can't issue new ones, but its old ones stay valid", async function () {
      const { registry, institution } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await registry.connect(institution).issue(h);
      await registry.removeIssuer(institution.address);
      await expect(registry.connect(institution).issue(hashCertificate(cert({ salt: newSalt() }))))
        .to.be.revertedWithCustomError(registry, "NotAccredited");
      expect((await registry.verify(h)).valid).to.equal(true);
    });
  });

  describe("verifying", function () {
    it("a certificate with a changed grade, name or date fails", async function () {
      const { registry, institution } = await loadFixture(deploy);
      await registry.connect(institution).issue(hashCertificate(cert()));
      for (const forged of [
        cert({ qualification: "Bachelor of Science in Computer Science" }),
        cert({ studentName: "Thandi Mokoena" }),
        cert({ awardedOn: "2025-12-04" }),
      ]) {
        const [valid, issuer] = await registry.verify(hashCertificate(forged));
        expect(valid).to.equal(false);
        expect(issuer).to.equal(ethers.ZeroAddress);
      }
    });

    it("stores no personal details on-chain, only the hash", async function () {
      const { registry, institution } = await loadFixture(deploy);
      const tx = await registry.connect(institution).issue(hashCertificate(cert()));
      const data = (await tx.getTransaction()).data.toLowerCase();
      const nameHex = Buffer.from("Thando").toString("hex");
      expect(data.includes(nameHex)).to.equal(false);
    });
  });

  describe("revoking", function () {
    it("the issuing institution can revoke, and verify then reports it", async function () {
      const { registry, institution } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await registry.connect(institution).issue(h);
      await expect(registry.connect(institution).revoke(h, "Academic misconduct"))
        .to.emit(registry, "CertificateRevoked").withArgs(h, institution.address, "Academic misconduct");
      const [valid, , , , revokedAt] = await registry.verify(h);
      expect(valid).to.equal(false);
      expect(revokedAt).to.equal(await time.latest());
    });

    it("another institution or the registry owner can't revoke it", async function () {
      const { registry, institution, otherInstitution, owner } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await registry.connect(institution).issue(h);
      await expect(registry.connect(otherInstitution).revoke(h, "x")).to.be.revertedWithCustomError(registry, "NotYourCertificate");
      await expect(registry.connect(owner).revoke(h, "x")).to.be.revertedWithCustomError(registry, "NotYourCertificate");
    });

    it("can't revoke twice or revoke something never issued", async function () {
      const { registry, institution } = await loadFixture(deploy);
      const h = hashCertificate(cert());
      await expect(registry.connect(institution).revoke(h, "x")).to.be.revertedWithCustomError(registry, "UnknownCertificate");
      await registry.connect(institution).issue(h);
      await registry.connect(institution).revoke(h, "x");
      await expect(registry.connect(institution).revoke(h, "x")).to.be.revertedWithCustomError(registry, "AlreadyRevoked");
    });
  });
});
