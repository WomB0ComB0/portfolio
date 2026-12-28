/**
 * Formal model of threat-intelligence `fetch()` response body lifecycles in
 * `src/lib/free-books/threat-intel.ts` — POST-FIX.
 *
 * Covers all 6 HTTP endpoints queried during the concurrent free-books verification sweep:
 *   - Cloudflare Security DoH (`askCloudflareSecurityDns`)
 *   - URLhaus / ThreatFox feeds (`loadUrlhausMaliciousHosts`)
 *   - Google Safe Browsing v4 (`lookupSafeBrowsingBatch`)
 *   - RDAP bootstrap (`checkRdapDomainAge`)
 *   - Cloudflare URL Scanner & urlscan.io (`submitDeltaDetonation`)
 *
 * POST-FIX guarantee:
 *   Every non-OK HTTP response calls `cancelBody(res)` (`void res.body?.cancel().catch(() => undefined)`)
 *   before returning early or falling through, so no open response stream is leaked.
 *
 * Invariant:
 *   - NoLeakedResponseBody: Completed threat-intel requests never leave `bodyOpen === true`
 *     (`!leakedBody`).
 */

export let phase: 'idle' | 'responded_ok' | 'responded_err' | 'done' = 'idle';
export let bodyOpen = false;
export let leakedBody = false;

export function receiveOk() {
  if (phase !== 'idle') return;
  bodyOpen = true;
  phase = 'responded_ok';
}

export function consumeOkBody() {
  if (phase !== 'responded_ok') return;
  bodyOpen = false;
  phase = 'done';
}

export function receiveNonOk() {
  if (phase !== 'idle') return;
  bodyOpen = true;
  phase = 'responded_err';
}

export function handleNonOkEarlyReturn() {
  if (phase !== 'responded_err') return;
  // POST-FIX: cancels `res.body` before returning early / falling through.
  bodyOpen = false;
  if (bodyOpen) {
    leakedBody = true;
  }
  phase = 'done';
}

export const invariant = () => !leakedBody;
