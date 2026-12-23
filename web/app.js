/* global ethers, CertLib */
"use strict";

const ABI = [
  "function verify(bytes32) view returns (bool valid, address issuer, string institution, uint64 issuedAt, uint64 revokedAt)",
];
const $ = (id) => document.getElementById(id);
let registry;

function formatDate(seconds) {
  return new Date(Number(seconds) * 1000).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });
}

function show(verdictClass, title, note, cert, hash) {
  const verdict = $("verdict");
  verdict.className = `verdict ${verdictClass}`;
  verdict.textContent = title;
  if (note) {
    const small = document.createElement("small");
    small.textContent = note;
    verdict.appendChild(small);
  }
  const dl = $("details");
  dl.replaceChildren();
  const rows = cert ? [
    ["Student", cert.studentName], ["Student number", cert.studentNumber],
    ["Qualification", cert.qualification], ["Institution (claimed)", cert.institution],
    ["Awarded on", cert.awardedOn], ["Certificate ID", cert.certificateId],
  ] : [];
  for (const [label, value] of rows) {
    const dt = document.createElement("dt"); dt.textContent = label;
    const dd = document.createElement("dd"); dd.textContent = value ?? "-";
    dl.append(dt, dd);
  }
  $("hash").textContent = hash || "-";
  $("result").hidden = false;
}

async function check(text) {
  let cert, hash;
  try {
    cert = JSON.parse(text);
    hash = CertLib.hashCertificate(cert);
  } catch (err) {
    show("bad", "This isn't a valid certificate file", err.message, null, null);
    return;
  }
  if (!registry) {
    show("bad", "Can't reach the registry", "Start the local blockchain and deploy first (see README).", cert, hash);
    return;
  }
  try {
    const [valid, , institution, issuedAt, revokedAt] = await registry.verify(hash);
    if (valid) {
      show("good", "✔ Genuine certificate", `Issued by ${institution} on ${formatDate(issuedAt)}.`, cert, hash);
    } else if (revokedAt > 0n) {
      show("bad", "✖ This certificate was revoked", `${institution} revoked it on ${formatDate(revokedAt)}.`, cert, hash);
    } else {
      show("bad", "✖ Not found in the registry",
        "It was never issued, or some detail on it was changed after it was issued.", cert, hash);
    }
  } catch (err) {
    show("bad", "Can't reach the registry", err.shortMessage || err.message, cert, hash);
  }
}

async function connect() {
  try {
    const res = await fetch("deployment.json", { cache: "no-store" });
    if (!res.ok) throw new Error("No deployment.json yet");
    const info = await res.json();
    const provider = new ethers.JsonRpcProvider(info.rpcUrl || "http://127.0.0.1:8545");
    registry = new ethers.Contract(info.address, ABI, provider);
    const net = await provider.getNetwork();
    $("network").textContent = `Registry ${info.address} on chain ${net.chainId}`;
  } catch (err) {
    $("network").textContent = `Not connected: ${err.message}`;
  }
}

function readFile(file) {
  if (file) file.text().then(check);
}

$("file").addEventListener("change", (e) => readFile(e.target.files[0]));
$("check-paste").addEventListener("click", () => check($("paste").value));
const drop = $("drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); readFile(e.dataTransfer.files[0]); });

connect();
