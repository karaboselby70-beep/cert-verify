// Turns a certificate record into the fingerprint (hash) stored on-chain.
// Works in Node (require) and in the browser (window.CertLib, needs window.ethers).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("ethers"));
  else root.CertLib = factory(root.ethers);
})(typeof self !== "undefined" ? self : this, function (ethers) {
  "use strict";

  const REQUIRED = ["certificateId", "studentName", "studentNumber", "qualification", "institution", "awardedOn", "salt"];

  function clean(value) {
    return String(value).normalize("NFC").trim().replace(/\s+/g, " ");
  }

  /** Checks the record and returns a copy with tidy values. Throws on bad input. */
  function normalise(cert) {
    if (!cert || typeof cert !== "object") throw new Error("Certificate must be an object");
    const out = {};
    for (const key of REQUIRED) {
      if (cert[key] === undefined || cert[key] === null || clean(cert[key]) === "") {
        throw new Error(`Missing field: ${key}`);
      }
      out[key] = clean(cert[key]);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.awardedOn)) throw new Error("awardedOn must be YYYY-MM-DD");
    if (!/^0x[0-9a-fA-F]{64}$/.test(out.salt)) throw new Error("salt must be 32 bytes of hex (0x + 64 chars)");
    out.salt = out.salt.toLowerCase();
    return out;
  }

  /** Same record in, same text out: keys sorted, values tidied, extra fields ignored. */
  function canonicalJson(cert) {
    const n = normalise(cert);
    return JSON.stringify(Object.fromEntries(Object.keys(n).sort().map((k) => [k, n[k]])));
  }

  function hashCertificate(cert) {
    return ethers.keccak256(ethers.toUtf8Bytes(canonicalJson(cert)));
  }

  /** A fresh random salt, so nobody can guess a hash from public details like a name. */
  function newSalt() {
    return ethers.hexlify(ethers.randomBytes(32));
  }

  return { REQUIRED, normalise, canonicalJson, hashCertificate, newSalt };
});
