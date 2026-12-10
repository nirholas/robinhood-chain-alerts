# Security Policy

## Reporting a vulnerability

Please do not open a public issue for a vulnerability.

Use GitHub's private reporting: https://github.com/nirholas/robinhood-chain-alerts/security/advisories/new

You will get an acknowledgement within 3 business days and a status update within 10. Fixes ship in the next release with credit to the reporter unless you prefer otherwise.

## Scope

In scope: this repository's code and its documented configuration. Out of scope: third-party services it talks to, and findings that need a compromised machine or a leaked key.

## Supported versions

The latest release (or the default branch when there are no releases) receives fixes.

<!-- pq-crypto:start -->
## Cryptography and post-quantum readiness

Reviewed 2026-12-10 against NIST FIPS 203 (ML-KEM), FIPS 204 (ML-DSA) and FIPS 205 (SLH-DSA), NIST IR 8547 and NSA CNSA 2.0.

| Area | What this repository uses | Quantum status |
|---|---|---|
| Transport (Node.js) | TLS comes from the OpenSSL bundled with Node. `engines.node` is `^22.20.0 \|\| >=24.5.0`. | Node 22.20+ and 24.5+ bundle OpenSSL 3.5, which offers the hybrid X25519MLKEM768 key exchange (X25519 plus ML-KEM-768, FIPS 203) by default. Node 18 and 20 are end of life and bundle OpenSSL 3.0, which cannot negotiate it. |
| EVM keys | The bot holds no private key. It only reads Robinhood Chain and verifies wallet-link proofs: `verifyMessage` from `viem` checks an EIP-191 secp256k1 signature that the user's own wallet produced. Link nonces come from `crypto.randomUUID` and are single use. | secp256k1 ECDSA is quantum-vulnerable, on the same IR 8547 dates as ECDSA. The signer is the user's wallet, so only an Ethereum protocol change (for example account abstraction with a post-quantum verifier) can move it. Nothing to migrate here. |
| Application signatures | The only verified signature is the Discord interaction signature: Ed25519, checked against `DISCORD_PUBLIC_KEY` with Node `crypto`. Discord is the signer and the repository never signs anything. | Ed25519 is quantum-vulnerable, but the scheme is set by Discord, so it cannot be migrated or co-signed here. Revisit if Discord publishes a post-quantum interaction signature. |

Dates that apply: NIST IR 8547 (final, October 2026) deprecates quantum-vulnerable signatures and key establishment (RSA, ECDSA, EdDSA, ECDH) after 2030 and disallows them after 2035, and disallows 112-bit symmetric ciphers in 2030. CNSA 2.0 requires quantum-resistant algorithms in new US National Security System acquisitions from 2027-01-01. AES-256 and SHA-256 or stronger keep their security margin against quantum search.

Report a weakness in this section the same way as any other vulnerability. To re-run the scan: `node scripts/pq-scan.mjs <path-to-this-repo>` from [nirholas/three.ws](https://github.com/nirholas/three.ws).
<!-- pq-crypto:end -->
