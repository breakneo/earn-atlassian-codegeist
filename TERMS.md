# Terms of Service — RecallDispatch

Effective Date: November 30, 2026  
Maintainer: Rick Ren (`breakneo`)  
Repository: `https://github.com/breakneo/earn-atlassian-codegeist`

## 1. Acceptance of Terms

By installing or using **RecallDispatch** on an Atlassian Jira site, you agree to these Terms of Service and the open-source [MIT License](./LICENSE).

## 2. Intended Use & Regulatory Disclaimer

RecallDispatch aggregates public safety recall bulletins from official U.S. government APIs (NHTSA vPIC, NHTSA Recalls, and CPSC SaferProducts) and computes deterministic risk prioritization, SLA guidance, and tamper-evident SHA-256 audit digests to support operational triage inside Jira.

- **Advisory Tool Only**: RecallDispatch is an operational workflow assistant and does **not** constitute legal, regulatory, automotive engineering, or workplace safety certification.
- **Official Verification Required**: Operators and fleet/facility safety officers must verify critical **`DO NOT DRIVE` (`parkIt`)**, **`PARK OUTSIDE` (`parkOutSide`)**, and remedy instructions directly against official OEM notices and NHTSA/CPSC publications before returning vehicles or equipment to service.

## 3. Availability & External Dependencies

RecallDispatch relies on third-party government APIs (`vpic.nhtsa.dot.gov`, `api.nhtsa.gov`, `www.saferproducts.gov`) and Atlassian Forge / Cloudflare Workers infrastructure. When live government feeds experience temporary timeouts or HTTP errors, RecallDispatch surfaces data-source status transparently and falls back to bundled regulatory reference records where marked.

## 4. Warranty & Liability

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR MAINTAINERS BE LIABLE FOR ANY CLAIM, DAMAGES, OR OTHER LIABILITY ARISING FROM THE USE OF THIS SOFTWARE.

## 5. Support

Questions or bug reports may be submitted at `https://github.com/breakneo/earn-atlassian-codegeist/issues`.
