# Mainland China image mirror — findings and action plan

Status: **implemented & active runbook** (OSS fallback bucket `lyeutsaon-mirror.oss-cn-hangzhou.aliyuncs.com`).
Date of investigation: 2026-10-06.

## Problem

A mainland China visitor (mobile, no VPN, ~22:00–23:00 CST evening peak)
reported gallery pages `p1/`–`p6/` loading with text but **no images** —
broken-image icons showing the alt captions. The homepage rendered fine,
including its background photo.

## Root cause (confirmed by measurement)

All site assets — including ~406 MB of photos — are served same-origin from
GitHub Pages (Fastly IPs) via `www.lyeutsaon.com`. GitHub Pages is not
hard-blocked in China but is throttled/unstable, worst at evening peak.
Measured from a Shanghai connection (VPN off, Oriental Cable Network):

| Measurement                   | Result                                 |
| ----------------------------- | -------------------------------------- |
| `www.lyeutsaon.com` HTML      | 200 OK, ~1 s                           |
| Single 45 KB gallery AVIF     | 200 OK but ~0.6–0.9 s TTFB per request |
| 10 gallery images, 6 parallel | aggregate ~0.8 MB/s                    |
| 6.2 MB AVIF, single stream    | ~1.5 MB/s sustained                    |
| google.com                    | timeout (blocked, expected)            |

Why the homepage photo survived but gallery images failed (same evening,
first visit — no service-worker cache involved):

1. Homepage background is one 385 KB request preloaded at navigation start
   (`index.html` head), alone, during the fresh-connection grace window.
2. A gallery page needs ~20 foreground images + (pre-fix) ~150 background
   preloads from `js/preloader.js` — 170 probabilistic requests on a marginal
   link; failures have no retry, so each becomes a permanent broken icon.
3. GFW connection resets kill all in-flight HTTP/2 streams at once → many
   broken icons appearing simultaneously.

## Fixes already shipped (2026-10-06)

- `perf(gallery): remove unused render-blocking Google Fonts links` —
  the Open Sans / Noto Serif `<link>`s were referenced by no CSS; they
  render-blocked for users who cannot reach `fonts.googleapis.com`.
- `perf(preloader): skip cross-page preloading on slow connections` —
  `js/preloader.js` now skips the ~150 cross-page image preloads when
  `navigator.connection.saveData` or `effectiveType` ∈ slow-2g/2g/3g.

These reduce self-inflicted load but **cannot fix the throttled origin** —
that requires the mirror below.

## Chosen architecture: object-storage mirror as image fallback

- **Primary stays GitHub Pages** — overseas visitors see zero change
  (EdgeOne full-site CDN was rejected: independent reviews rate its
  EU/Americas performance "average", and its free plan is raffle-gated).
- **Fallback: Alibaba Cloud OSS bucket, Hangzhou region, public read,**
  accessed via the default endpoint URL
  `https://<bucket>.oss-cn-hangzhou.aliyuncs.com/assets/img/...`.
    - Region choice: any eastern mainland region is equivalent for a
      nationwide audience (same Alibaba backbone/peering, same mainland
      pricing); Hangzhou chosen because the site owner lives there, which
      marginally speeds up admin uploads/syncs.
    - Default endpoint URLs need **no ICP filing** (ICP only applies when
      binding a custom domain to mainland hosting/CDN).
    - Measured TTFB from Shanghai: **69 ms** to `oss-cn-shanghai`
      (vs ~600–900 ms to GitHub Pages). Tencent COS Shanghai measured
      222 ms — acceptable alternative.
    - Gallery `<img>` tags gain `data-fallbacks` entries pointing at the
      mirror; `js/loader/imageFallback.js` retries there only when the
      primary fails. Only failing (typically mainland, peak-hour) requests
      ever touch the mirror.

## Cost (2026 pricing, pay-as-you-go)

- Storage ¥0.09/GB/month → 406 MB ≈ **¥0.04/month**.
- Outbound traffic ¥0.50/GB (08:00–24:00), ¥0.25/GB (00:00–08:00);
  inbound free. Mirror only serves _failed_ requests (~15 MB per fully
  failed gallery view): 100 such views/month ≈ **¥0.8**, 1,000 ≈ ¥7.5.
- Realistic total: **¥1–5/month**. No monthly minimum.
- Viral-traffic math: non-China virality costs ~¥0 on OSS (fallback never
  fires — GitHub Pages absorbs it). Worst case — 1M mainland views with
  100% fallback — ≈ ¥7,500 for that month. Guardrails below cap this risk.

## Cost guardrails (configure at bucket creation time)

1. **Referer anti-hotlink whitelist (防盗链)** on the bucket: allow only
   `*.lyeutsaon.com` (+ empty referer for direct loads). Prevents third
   parties from embedding the OSS URLs and billing their traffic to us.
2. **Billing alerts** in the Alibaba Cloud expense center: threshold alarms
   at e.g. ¥20/¥50/¥100 so a spike emails you the same day, not on the bill.
3. **Mirror the derived tiers only** (`-768`/`-1200`/`-2048` AVIF+WebP, not
   the multi-MB originals) — caps a full-fallback gallery view at ~5–10 MB
   instead of ~25 MB and roughly halves worst-case traffic. This revises
   action item 3: tiers-only is the safer default.
4. **Hard cap via account balance**: OSS has no native monthly spending
   cap (resource packs overflow into pay-as-you-go; budgets are
   alerts-only). The practical hard cap: top up the account with exactly
   the budget (e.g. ¥100), disable auto-recharge — OSS auto-suspends on
   exhausted balance (欠费停服), resuming on recharge within 15 days.
   Caveats: hourly settlement lag means a small overshoot is possible, and
   the 延停权益 grace means suspension is not instant. When suspended, the
   site degrades to GitHub-Pages-only behavior (today's status quo) — the
   primary is unaffected. Optional true automation: billing-alert webhook →
   Function Compute → set bucket ACL private; build only if China traffic
   becomes significant.

## Action items (in order)

1. **Register** Alibaba Cloud (China) account + real-name verification
   (~10 min via Alipay/ID). Enable OSS. ✅ Done 2026-10-09.
2. **Create bucket**: region `oss-cn-hangzhou`, standard storage, local
   redundancy (LRS — the mirror is rebuildable from git, and ZRS is a
   one-way, pricier option), **public read**, versioning off. ✅ Done
   2026-10-09: `https://lyeutsaon.oss-cn-hangzhou.aliyuncs.com`
   (migrated to `https://lyeutsaon-mirror.oss-cn-hangzhou.aliyuncs.com` on
   2026-11-19 after `lyeutsaon` was purged past the 15-day suspension window)
   (Block Public Access disabled, 公共读 ACL, Referer whitelist
   `*.lyeutsaon.com` + empty referer + query-string truncation, billing
   alerts 50/80/100% of ¥100 + low-balance alert).
3. **Sync script**: ✅ `scripts/sync-mirror.sh` (`make sync-mirror`) —
   uploads only `*.avif`/`*.webp` (derived tiers; see "Cost guardrails"
   #3), idempotent via `aliyun oss cp -r -u --include`. Prerequisites:
   `brew install aliyun-cli` (installed 2026-10-09) and
   `aliyun configure` with a RAM AccessKey scoped to the bucket,
   region `cn-hangzhou`. ✅ Done 2026-10-09: RAM user `oss-mirror-sync`
   (policy `tpl-oss-bucket-put-object` + a bucket-level `ListObjects`
   statement — the CLI's `-u` check needs it); first sync uploaded 782
   tier files, 202 MB in 66 s. Mirror verified 2026-10-09: object URL
   returns 200 with empty or `*.lyeutsaon.com` referer, 403 for foreign
   referers (anti-hotlink works), 404 for missing objects.
4. **Generator + fallback wiring**: ✅ Done 2026-10-09.
    - `scripts/build-page.mjs` emits
      `data-fallbacks='["<oss-origin>/assets/img/<pageId>/<base>-1200.webp"]'`
      on every gallery `<img>` (origin constant `MIRROR_ORIGIN`).
    - `js/loader/imageFallback.js` strips sibling `<source>` elements and
      `srcset`/`sizes` on fallback — required because setting `img.src`
      inside `<picture>` re-runs source selection and would re-pick the
      failed origin.
    - Tests: `tests/js/loader/imageFallback.test.js` (picture stripping)
      and `tests/js/page-builder.test.js` (generated markup carries the
      fallback + CSP origin).
5. **CSP update**: ✅ Done 2026-10-09 — the OSS origin added to `img-src`
   in `index.html` and the portfolio template; pages regenerated via
   `make page ID=pN` for all six (regeneration also covers the template
   CSP).
6. **Verify**: `make precommit-fix` green (814 tests); mirror fetch matrix
   verified (200/403/404 — see item 3). **Remaining:** push the fallback
   commits, then from a mainland connection (VPN off) force a primary
   failure (e.g. block `www.lyeutsaon.com` in /etc/hosts or devtools) and
   confirm gallery images load from the mirror; ideally have the original
   reporter retest at ~22:00.
7. **Deploy cadence**: re-run `make sync-mirror` whenever `make images`
   regenerates tiers or new pages are added (`make page ID=pN`).

Note for verification runs from a mainland connection: `github.com` git
operations (push/fetch) are blocked/unstable on a direct connection while
GitHub Pages keeps serving fine — do git operations with the VPN on, and
site/mirror probing with it off.

## Side findings (cleaned up 2026-10-06)

- Deleted unreferenced `assets/img/mobile_background.{webp,avif,jpg}`
  (~3.4 MB) — all breakpoints in `css/main_style.css` use
  `desktop_background.*`.
- Removed `fonts.googleapis.com` / `fonts.gstatic.com` from the CSP
  style-src/font-src in `index.html` and the portfolio template (nothing
  fetches from them since the Google Fonts links were dropped).

## Troubleshooting and recovery

- **Local probe:** Run `make mirror-check` (`scripts/check-mirror.sh`) to verify
  direct GitHub Pages origin (`Server: GitHub.com`, no Cloudflare proxy/ECH/Rocket
  Loader), apex HTTPS 301 redirect, fallback markup, CSP, byte parity, and OSS
  200/403/404. On non-200 OSS responses, it prints the `<Code>` and `<EC>` XML
  fields. Run `make china-probe` (`scripts/probe-china.mjs`) to verify AliDNS
  (`223.5.5.5`) A/TYPE65 records and live Mainland China HTTPS reachability
  across China Mobile, China Telecom, and China Unicom via Globalping.

### DNS & origin invariants (Cloudflare DNS-only)

- **`lyeutsaon.com` and `www.lyeutsaon.com` MUST stay `DNS only` (grey cloud)**
  in Cloudflare DNS — **never orange-cloud (Proxied)**:
    - Apex `@`: four `A` records (`185.199.108.153`, `185.199.109.153`,
      `185.199.110.153`, `185.199.111.153`), all `DNS only`.
    - `www`: `CNAME` → `ryusoh.github.io`, `DNS only`.
    - Leave `api.lyeutsaon.com` (Cloudflare Worker) `Proxied`, and leave MX/SPF/DKIM
      email routing records untouched.
- **Why Cloudflare Free Proxy breaks Mainland China visitors (incident 2026-11-19):**
    1. Cloudflare Free automatically publishes a `TYPE65` (`HTTPS`) DNS record
       advertising `ech=...cloudflare-ech.com...` and `alpn="h3,h2"` (visible
       inside China on AliDNS/DNSPod and ISP resolvers). Modern browsers attempt
       TLS ECH + QUIC handshakes that China's GFW interferes with/resets
       (`ERR_CONNECTION_RESET`), even while plain `curl` (which ignores `TYPE65`)
       may appear to succeed.
    2. Cloudflare Free Anycast IPv4/IPv6 (`104.21.x.x`, `172.67.x.x`,
       `2606:4700:...`) suffers 20–100% evening packet loss and 15s TCP/TLS
       timeouts from China Mobile/Unicom/Telecom, whereas direct GitHub Pages
       Fastly serves with ~0% loss and 80–200 ms RTT.
    3. Cloudflare Rocket Loader rewrites `<script>` tags behind an extra
       Cloudflare fetch (and injected malformed `<foreignObject>` around inline
       SVG sprites), preventing `imageFallback.js` from running when Cloudflare
       stalls.
    4. Note: macOS BSD `dig` ignores the `HTTPS` keyword and falls back to `A`;
       always query `dig TYPE65` or DoH `type=65` (`make china-probe`).
- **Recovering GitHub Pages HTTPS after switching off Cloudflare Proxy:**
    1. Flip `www` and all 4 apex `A` records to `DNS only` (grey cloud).
    2. Because Cloudflare blocked Let's Encrypt renewal, GitHub Pages temporarily
       serves `*.github.io` with `https_enforced: false` (`https_certificate: null`).
    3. In GitHub repo **Settings → Pages**, click **Remove** on the custom domain,
       re-enter `www.lyeutsaon.com`, and click **Save** to immediately trigger
       DNS validation and Let's Encrypt SAN cert issuance (`www.lyeutsaon.com` +
       `lyeutsaon.com`). Wait ~2–5 minutes until `https_certificate.state` is
       `approved`, then enable **Enforce HTTPS**.
    4. Confirm with `make mirror-check && make china-probe`.
- **`403 AccessDenied` with `EC: 0003-00000905`:**
    1. Check a nonexistent bucket name (`curl -sSI https://<nonexistent>.oss-cn-hangzhou.aliyuncs.com/x`)
       vs the live mirror: `404 NoSuchBucket` (`0015-00000101`) vs `403`
       (`0003-00000905`) means the bucket exists/is held, not simply missing.
    2. Do **not** run `aliyun oss ls` (`oss:ListBuckets`) with `oss-mirror-sync`
       — it lacks `ListBuckets` and triggers a Cloud Security `GetService`
       alert; use `aliyun oss stat oss://<bucket>/assets/img/p1/DSCF4775-1200.webp`
       or `aliyun sts GetCallerIdentity` instead.
    3. In the Alibaba Cloud Console (`主账号`), check **Billing & Cost**
       (`可用额度 > 0`) and **OSS Console**: if OSS shows `尚未开通对象存储服务 OSS`
       and `主账号` sees `缺少 oss:GetBucketInfo`, the account passed the 15-day
       overdue retention window and the old bucket name may be locked/purged.
- **Replacing a purged bucket:** Create the replacement bucket in
  `oss-cn-hangzhou` (Standard, LRS, `公共读`, Block Public Access disabled,
  Referer whitelist `*.lyeutsaon.com` + empty Referer + query-string
  truncation), attach the least-privilege RAM policy below to
  `oss-mirror-sync`, update the mirror origin across `scripts/build-page.mjs`,
  `scripts/templates/portfolio-shell.html`, `index.html`, `p1/`–`p6/`,
  `scripts/sync-mirror.sh`, `scripts/check-mirror.sh`, and
  `tests/js/page-builder.test.js`, then run `make sync-mirror && make mirror-check`.

```json
{
    "Version": "1",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": ["oss:ListObjects", "oss:GetBucketInfo"],
            "Resource": ["acs:oss:*:*:lyeutsaon-mirror"]
        },
        {
            "Effect": "Allow",
            "Action": [
                "oss:GetObject",
                "oss:PutObject",
                "oss:AbortMultipartUpload",
                "oss:ListParts"
            ],
            "Resource": ["acs:oss:*:*:lyeutsaon-mirror/*"]
        }
    ]
}
```
