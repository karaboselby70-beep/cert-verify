# Certificate Verification on the Blockchain

[![tests](https://github.com/karaboselby70-beep/cert-verify/actions/workflows/ci.yml/badge.svg)](https://github.com/karaboselby70-beep/cert-verify/actions/workflows/ci.yml)

Fake qualifications are a real problem for employers: checking a certificate usually means emailing the institution and waiting days. This project lets an accredited institution record a **fingerprint** of every certificate it awards on an Ethereum blockchain, so anyone can check in seconds that a certificate is **genuine, unchanged and not revoked**, without contacting the institution and without any personal data going on-chain.

Built with **Solidity**, **Hardhat**, **ethers.js** and a plain HTML/JS verifier page.

| Genuine | Edited after issue | Revoked |
|---|---|---|
| ![Genuine certificate](docs/cert-genuine.png) | ![Forged certificate](docs/cert-forged.png) | ![Revoked certificate](docs/cert-revoked.png) |

## How it works

1. **Accreditation.** The registry owner (for example a qualifications authority) adds institutions that may issue certificates. Anyone else is refused.
2. **Issuing.** For each graduate, the institution builds a certificate record (name, student number, qualification, date, ID) plus a random 32-byte **salt**, and stores only `keccak256(record)` on-chain. A whole class goes in one transaction with `issueBatch`. The graduate gets the record as a small JSON file.
3. **Verifying.** An employer drops the graduate's file into the verifier page. The page rebuilds the fingerprint *in the browser* and asks the contract about it with a free, read-only call:
   - fingerprint found, not revoked → **Genuine**, with the issuing institution and date
   - fingerprint found, revoked → **Revoked**, with the date
   - fingerprint not found → **Not found**: never issued, or a single detail was changed (one letter in the name or a different qualification gives a completely different hash)
4. **Revoking.** Only the institution that issued a certificate can revoke it (for example after academic misconduct). The registry owner can't, and neither can another institution.

### Why only a hash on-chain (POPIA)

Blockchains are public and permanent, so putting names or student numbers on one would break South Africa's POPIA (and GDPR) the day it was written. The contract stores no personal information at all, and a test checks that the issuing transaction doesn't contain the student's name. The random salt matters too: without it, someone could guess a hash by trying common names and qualifications.

The record is **canonicalised** before hashing (keys sorted, spaces tidied, Unicode normalised), so the same certificate always gives the same fingerprint, whatever order the fields are in or however the name was typed.

## Project layout

```
contracts/CertificateRegistry.sol   the smart contract
lib/certificate.js                  canonical JSON + salt -> keccak256 (Node and browser)
tasks/certs.js                      CLI: deploy, issue, check, revoke
test/                               20 tests (contract + hashing)
web/                                verifier page (vendored ethers.js, no build step)
scripts/serve.js                    tiny static server for the page
data/sample-class.json              5 fictional graduates
```

## Run it

Needs Node.js 22 or newer (Hardhat 2.30 requires it).

```bash
npm install
npm test                      # 20 tests

# Terminal 1: a local Ethereum chain
npm run chain

# Terminal 2: deploy, issue a class, check certificates
npm run deploy
npm run issue                 # writes out/certificates/*.json
npm run check -- out/certificates/RIT2023001-2026-1.json
npm run revoke -- out/certificates/RIT2023005-2026-5.json --reason "Academic misconduct"

# Verifier page at http://localhost:8080
npm run web
```

Sample output:

```
$ npm run issue
RIT2023001-2026-1  Thando Mokoena   0xf7fb7f17e0832c82844ff89da03f4bfdf6119300a6047bdb12f2ba903eb758ac
RIT2023002-2026-2  Lerato Dlamini   0xda378008ef59d85ae5ce55032d0172186484c11273ad06c9ef8f744cb18aa7c7
...
Issued 5 certificates in one transaction (gas used: 160596).

$ npm run check -- forged.json            # qualification edited to a BSc
NOT FOUND - this certificate was never issued, or its details were changed

$ npm run check -- out/certificates/RIT2023005-2026-5.json
REVOKED by Riverside Institute of Technology on 2026-12-23 08:16 UTC
```

The institution, graduates and accounts are fictional; everything runs on a local Hardhat chain, so nothing costs real money. To use a public test network (for example Sepolia), add it under `networks` in `hardhat.config.js` with your own RPC URL and test account.

## Tests

- **Contract:** only the owner accredits; unaccredited accounts can't issue; no double issuing; batch issuing; removed institutions keep their old certificates valid; edited name, qualification or date fails; no personal data in the transaction; only the issuing institution can revoke; revoke twice or revoke unknown fails.
- **Hashing:** field order and extra spaces don't change the hash; real changes do; accented names typed two ways match; salts differ; bad input is rejected.

GitHub Actions runs the tests and an end-to-end deploy, issue and check on a fresh chain for every push.

## Notes

`hardhat.config.js` compiles with the `solc` npm package instead of downloading a native compiler, so builds also work on networks that block the compiler download.

## Ideas for next steps

- QR code on the printed certificate that opens the verifier with the file preloaded
- Multi-signature registry owner so no single account can accredit institutions
- Deploy to a public testnet and host the verifier on GitHub Pages

## License

MIT
