import { generateKeyPairSync, randomBytes, X509Certificate } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { md, pki } from "node-forge";
import { defaultPort, lan, privateIPv4 } from "@office-bot/shared";

// The phone trusts this single certificate via the QR, independently of
// the address DHCP assigns. Never add it to the system trust store.
function createIdentity() {
  const keys = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const certificate = pki.createCertificate();
  certificate.publicKey = pki.publicKeyFromPem(keys.publicKey);
  certificate.serialNumber = "01" + randomBytes(16).toString("hex");
  certificate.validity.notBefore = new Date(Date.now() - 86400000);
  certificate.validity.notAfter.setFullYear(new Date().getFullYear() + 10);
  const subject = [{ name: "commonName", value: "Office Bot" }];
  certificate.setSubject(subject);
  certificate.setIssuer(subject);
  certificate.setExtensions([
    { name: "basicConstraints", cA: false },
    { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
    { name: "extKeyUsage", serverAuth: true },
  ]);
  certificate.sign(pki.privateKeyFromPem(keys.privateKey), md.sha256.create());
  return pki.certificateToPem(certificate) + keys.privateKey;
}

export function localRoute(root: string, address: string, hostname?: string) {
  privateIPv4.parse(address);
  const path = join(root, "wifi.pem");
  if (!existsSync(path)) {
    writeFileSync(path, createIdentity(), { mode: 0o600, flag: "wx" });
  }
  const pem = readFileSync(path, "utf8");
  const cert = new X509Certificate(pem);
  const fingerprint = cert.fingerprint256.replaceAll(":", "").toLowerCase();
  return {
    address,
    origin: "https://" + address + ":" + defaultPort,
    lan: lan.parse({ fingerprint, hostname }),
    tls: { key: pem, cert: cert.toString() },
  };
}

export type LocalRoute = ReturnType<typeof localRoute>;
