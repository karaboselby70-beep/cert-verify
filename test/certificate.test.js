const { expect } = require("chai");
const { canonicalJson, hashCertificate, newSalt, normalise } = require("../lib/certificate");

const base = {
  certificateId: "RIT2023001-2026-1",
  studentName: "Thando Mokoena",
  studentNumber: "RIT2023001",
  qualification: "Diploma in Software Development",
  institution: "Riverside Institute of Technology",
  awardedOn: "2026-12-04",
  salt: "0x" + "ab".repeat(32),
};

describe("certificate hashing", function () {
  it("gives the same hash whatever order the fields are in", function () {
    const reversed = Object.fromEntries(Object.entries(base).reverse());
    expect(hashCertificate(reversed)).to.equal(hashCertificate(base));
  });

  it("ignores extra spaces and extra fields, but not real changes", function () {
    const messy = { ...base, studentName: "  Thando   Mokoena ", note: "printed copy" };
    expect(hashCertificate(messy)).to.equal(hashCertificate(base));
    expect(hashCertificate({ ...base, studentNumber: "RIT2023002" })).to.not.equal(hashCertificate(base));
  });

  it("treats the same accented name typed two ways as equal", function () {
    const composed = { ...base, studentName: "Zoë Naidoo" };
    const decomposed = { ...base, studentName: "Zoe\u0308 Naidoo" };
    expect(hashCertificate(decomposed)).to.equal(hashCertificate(composed));
  });

  it("a different salt gives a different hash, so hashes can't be guessed", function () {
    expect(hashCertificate({ ...base, salt: newSalt() })).to.not.equal(hashCertificate(base));
    expect(newSalt()).to.match(/^0x[0-9a-f]{64}$/);
  });

  it("rejects missing fields, bad dates and bad salts", function () {
    const { studentName, ...noName } = base;
    expect(() => hashCertificate(noName)).to.throw("Missing field: studentName");
    expect(() => normalise({ ...base, awardedOn: "04/12/2026" })).to.throw("YYYY-MM-DD");
    expect(() => normalise({ ...base, salt: "0x1234" })).to.throw("salt");
  });

  it("produces sorted, compact JSON", function () {
    expect(canonicalJson(base).startsWith('{"awardedOn":"2026-12-04","certificateId"')).to.equal(true);
  });
});
