# 0018. Record retention, backups and the yearly archive

- Status: Accepted
- Departs from (pilot only): 0015 (backups; the Keys rule that only the owner holds the service-role key; the yearly audit pack being out of the pilot), 0007 (audit pack format). Both stay accepted and carry notes pointing here.
- Date: 2026-12-03
- Decider: Aayush Rai

## Context
Release 1 needs backups, a keep-alive and a storage watch (owner, 2026-12-03). ADR 0015 said "no backups during the pilot" because the firm keeps the paper receipts. But the firm relies on the archive as its record, and paper receipts fade. A storage spike (owner, 2026-12-03) found:

- **Supabase's backups never include Storage files.** Even on a paid plan, the database backup has the receipt rows but not the photos.
- **A free-plan project pauses after 7 days of low activity.** While it's paused the app doesn't work until the owner restores it.
- **GitHub disables scheduled workflows in public repositories after 60 days without repository activity.** This repo is public (ADR 0009), and the pilot may go quiet for weeks.
- **Cloudflare R2's free tier has 10 GB of storage.** The Supabase free plan has 1 GB of file storage and a 500 MB database (ADR 0015).

What the law asks of the firm. Crinkl doesn't decide retention for the firm (ADR 0007), but its defaults and the archive should make the firm's duties easy:

- **IRS retention periods** ("How long should I keep records?", irs.gov, reviewed 2026-12-03): 3 years in general; 6 years if unreported income is "more than 25% of the gross income shown on your return"; 7 years "if you file a claim for a loss from worthless securities or bad debt deduction"; employment tax records "at least 4 years after the date that the tax becomes due or is paid, whichever is later"; "indefinitely" if no return was filed or a return was fraudulent. Property records: "until the period of limitations expires for the year in which you dispose of the property."
- **Rev. Proc. 97-22** (1997-13 I.R.B. 9), electronic storage of books and records:
  - **§4.01** requires that a system "index, store, preserve, retrieve, and reproduce" the records. It also requires reasonable controls on integrity and accuracy, controls "to prevent and detect the unauthorized creation of, addition to, alteration of, deletion of, or deterioration of" stored records, periodic checks, and a retrieval system with an index. §4.01(3) requires "a high degree of legibility and readability": the observer "must be able to identify all letters and numerals positively and quickly."
  - **§4.02** defines the indexing system. For example, each stored document gets a unique identifier, and a separate list describes every document. Controls must protect the index from unauthorized changes.
  - **§7** (1997-13 I.R.B. 11) permits "the destruction of the original hardcopy books and records" once two conditions are met, "after the taxpayer: (1) has completed its own testing of the electronic storage system that establishes that hardcopy or computerized books and records are being reproduced in compliance with all the provisions of this revenue procedure; and (2) has instituted procedures that ensure its continued compliance with all the provisions of this revenue procedure." The pilot treats paper as the original (ADR 0015), so the firm shouldn't throw paper away on the strength of Crinkl alone.
- **16 CFR 314.4(c)(6)** (FTC Safeguards Rule):
  - (i) requires procedures for "the secure disposal of customer information in any format no later than two years after the last date the information is used in connection with the provision of a product or service to the customer to which it relates." The exceptions are information "necessary for business operations or for other legitimate business purposes," information "otherwise required to be retained by law or regulation," and cases where "targeted disposal is not reasonably feasible."
  - (ii) requires the firm to "periodically review your data retention policy to minimize the unnecessary retention of data."

Constraints: free tiers only. No receipt data goes to any outside processor beyond Supabase and Cloudflare (ADR 0015). The service-role key never goes to agents, the repo or the app (CLAUDE.md rule 8). And per ADR 0015's agent credentials gate, there's no Cloudflare CLI login on the owner's Mac while lane sessions can reach it.

## Options considered
Plan:
1. **Supabase Pro now:** daily database backups and no pausing, but it's paid and still leaves out Storage files. Rejected for now.
2. **Stay on the free plan:** pausing and storage are handled by the jobs below. Chosen.

Where the scheduled jobs run:
1. **GitHub Actions cron:** free, but scheduled workflows stop after 60 days without activity in a public repo, and the jobs' credentials would sit in GitHub. Rejected.
2. **The owner runs a script by hand:** depends on a person remembering, and the owner's Mac would then hold the credentials that the agent credentials gate keeps off it. Rejected.
3. **Cloudflare Worker cron triggers, backing up to Cloudflare R2:** free, no inactivity cut-off, and Cloudflare is already a processor (ADR 0015). Chosen.

The firm's long-term copy:
1. **ADR 0007's audit pack:** built on the server and made of untouched originals, which the pilot doesn't store (ADR 0015).
2. **A yearly archive the firm downloads and owns, built in the browser:** no server, no new processor. The firm keeps it whether or not Crinkl exists. Chosen.
3. **Sync to the firm's own cloud drive:** needs OAuth and adds another processor. Rejected for the pilot.

What the stored photo holds:
1. **The whole photo** (owner, 2026-12-02, [auto-crop spec](../tasks/2026-12-02-web-auto-crop.md)): nothing is lost when detection is wrong, but the background takes most of the bytes on a receipt that's small in the frame, and it keeps anything else in the frame readable ([#35's spec](../tasks/2026-12-03-web-legibility.md)).
2. **The detected receipt plus a margin:** smaller files and less unrelated content. A wrong detection is caught by #35's required check on the review screen ("The photo shows the whole receipt and every number is readable"). Chosen.

## Decision

**1. Plan.** Stay on the Supabase free plan for now. Revisit with the firm when storage requires it: when the storage watch first warns, or if pausing or limits disrupt work.

**2. Keep-alive.** A Cloudflare Worker cron job, daily, makes a request that counts as project activity, so the project never reaches 7 days of low activity. Never GitHub Actions. It uses only the publishable (anon) key. The build spec proves the request counts, for example by checking the project's activity in the dashboard after a quiet week.
- **Follow-up: keep-alive activity unverified** (owner, 2026-12-03). The code is in `workers/keep-alive/`, an owner-only path ([spec](../tasks/2026-12-03-keep-alive-worker.md)). anon has no grants on any table, so the daily request (`GET /rest/v1/firms`) gets permission denied (`42501`) and returns no rows. Postgres still checks the request, but whether a denied or zero-row query counts as project activity is unverified. For the first two weeks after deploying, the owner checks the Supabase dashboard's request counts and watches for Supabase's pause-warning email ([runbook](../runbook.md#keep-alive-worker)). If a warning arrives, the fallback is an api-lane PR that adds a dedicated keep-alive table with no client data and a narrow, documented anon exception.

**3. Weekly encrypted backup to R2.** A Cloudflare Worker cron job, weekly, copies every object in the receipts bucket and an export of the app's database tables to a private R2 bucket. Never GitHub Actions.
- **Encryption:** public-key. The Worker holds only the public key and encrypts each object before writing it to R2. The private key stays offline with the owner, so neither R2 nor the Worker can read a backup. manual-config records where the private key is kept, by name only.
- **Retention:** each weekly run leaves a point the owner can restore from, and 6 weeks of points are kept. Runs may be incremental: an unchanged photo is copied once and kept until the last restore point that contains it ages out. Older points are deleted, so anything deleted in Supabase is gone from R2 within 6 weeks.
- **Credential, for now:** the Supabase service-role key, held as a Cloudflare Worker secret that only the owner sets, in the Cloudflare dashboard. It's never in the repo, an agent session or the web app. This is a stated exception to CLAUDE.md rule 8 and to ADR 0015's Keys rule that only the owner holds the key. The Worker isn't the app, but Cloudflare now holds the key as well as the owner. Rule 8 gets a line naming it (STATUS follow-up). The Worker code lives on an owner-only path, and only the owner deploys it.
- **Follow-up: least-privilege credentials.** Replace the service-role key with credentials that can read but never change anything: Supabase S3 access keys for the files, and a read-only database role for the rows. There's a catch: Supabase's S3 authentication guide (checked 2026-12-03) says S3 access keys "provide full access to all S3 operations across all buckets and bypass RLS policies." So the follow-up first checks whether scoped, read-only keys exist. If they don't, it uses the guide's other option instead, an S3 session token from a dedicated backup user's JWT, which keeps RLS and gets read-only storage policies. That user would need to meet the `aal2` rule like any other.
- **Follow-up: Release 1 uses a monthly manual export instead** (owner, 2026-12-08). For Release 1, the backup is a monthly manual export. Each client's current-year archive is downloaded with the yearly archive tool (decision 5), its `SHA256SUMS` is checked, and it's encrypted and kept in owner-controlled storage, out of reach of agent sessions ([runbook](../runbook.md#monthly-ops-checklist), which also lists what an export doesn't cover). This Worker, and with it the service-role key exception above, moves to the MVP, where it must run before the firm stops keeping paper receipts. Why: R2 needs a card on file. The restore drill from an R2 backup moves with it. In Release 1 the restore check is retrieving and decrypting a stored export, then verifying its `SHA256SUMS`. Options considered rejected a manual export because it "depends on a person remembering". The owner accepts that risk for Release 1, because the firm keeps the paper receipts until the R2 backup runs.

**4. Storage watch.** The same Worker (or a sibling cron job) checks file storage and database size, and warns the owner well before 1 GB. It warns at 70% of each free-plan limit: 700 MB of files and 350 MB of database. It reads usage with the backup Worker's secret. The build spec picks a free warning channel. Any other credential, such as a Supabase Management API token, is a new exception that needs the owner's approval first.
- **Follow-up: moves to the MVP with the backup Worker** (owner, 2026-12-08). Without the backup Worker there's no secret to read usage with. In Release 1 the monthly ops check reads file storage in the Supabase dashboard against the 1 GB limit, and the owner warns the firm at 700 MB ([runbook](../runbook.md#monthly-ops-checklist)). The database size isn't checked in Release 1.

**5. Yearly archive, firm-owned.** For each client and year, staff can download one zip, built entirely in the browser from that client's confirmed receipts. It contains:
- **photos:** the stored receipt photos, in `year/month/` folders, named by date, vendor and total as in ADR 0007 (for example `2026-03-14_HomeDepot_84.12.jpg`), made unique when two match;
- **`index.csv`:** one row per receipt with its file name and fields, with the same columns and formula-injection guards as #31's CSV export. It serves as an index of the kind Rev. Proc. 97-22 §4.02 describes;
- **`SHA256SUMS`:** a SHA-256 checksum for every file, in the format `shasum -a 256 -c` reads, so the firm can check the files haven't changed or decayed. This supports the integrity checks §4.01 asks for;
- **`README`:** what the archive holds, the client, year, when it was made, and how to verify it with `SHA256SUMS`. It names no person or firm beyond the client's name the firm entered.

The firm keeps the archive on its own storage. The build spec picks how the zip is written; any new dependency needs owner approval.

**6. Stored photos cropped to the detected receipt plus a margin.** This reverses the owner's 2026-12-02 decision ([auto-crop spec](../tasks/2026-12-02-web-auto-crop.md)) that the stored photo stays whole. It's safe now because of #35's required photo check before Confirm ([#35's spec](../tasks/2026-12-03-web-legibility.md)): a person confirms the stored photo shows the whole receipt with every number readable, applying Rev. Proc. 97-22 §4.01(3)'s legibility test to each receipt.
- The density-based sizing from #35 stays: about 8 px per mm on the receipt, with its floor, cap and 2 MB limit.
- A manual crop still wins. With no usable detection, the whole photo is stored as in #35.
- The web build spec sets the margin.

**7. The firm writes a retention policy.** Crinkl provides the tools and these defaults. The firm writes, owns and approves the policy. It states:
- **10 years by default** for receipts and archives. That's longer than every fixed IRS period above.
- **Longer for property records:** until the limitations period runs out for the year the property is disposed of. Indefinitely where no return was filed or a return was fraudulent.
- **A stated business reason** for keeping customer information more than two years after last use, under the Safeguards disposal rule's exceptions (16 CFR 314.4(c)(6)(i)), plus a periodic review of the policy ((c)(6)(ii)).
- **What happens when a client leaves:** whether the firm hands the client their yearly archives, how long the firm keeps its own copy, and when the client is deleted from Crinkl. Deleted data leaves the backups within 6 weeks.

**Processors.** Cloudflare Workers runs the jobs and briefly holds, in memory, everything it backs up, plus the credential. Cloudflare R2 stores encrypted copies only. Both are Cloudflare, which ADR 0015 already names alongside Supabase, so no new outside processor is added. ADR 0012's terms also hold: neither is an LLM, and no receipt data goes to a third party for any purpose beyond hosting. The yearly archive is built in the browser and goes only to the firm.

## Consequences
- **Two copies.** A Supabase-side loss no longer means re-photographing from paper: the owner restores from R2. Separately, the firm holds its own yearly copy. Restoring isn't proven until a restore drill from an R2 backup passes (a Release 1 item).
- **Deletion lag.** A receipt or client deleted in Crinkl stays in R2 until its last restore point ages out, up to 6 weeks. The firm's retention policy and the privacy statement say so.
- **The privacy statement** must name R2 as where encrypted backups live, alongside Supabase and Cloudflare Pages.
- **The Worker is a new place holding the service-role key.** Anyone who controls the owner's Cloudflare account can read all data through it. The Cloudflare account needs MFA, and the least-privilege follow-up removes the write access. The Worker must be deployed without a Cloudflare CLI login on the owner's Mac while lane sessions can reach it (ADR 0015's agent credentials gate): through the dashboard, or from an isolated environment.
- **Losing the backup private key** makes every backup unreadable, and a leaked one opens all of them. manual-config records where the key is kept (never the key), and the restore drill proves the owner can use it.
- **Workers free-plan limits.** CPU time per run is small on the free plan (check the current figure in the build spec). Encrypting hundreds of megabytes in one run may not fit, so the build spec has to show the backup fits: for example incremental, one object per step, spread over several runs.
- **Cropped photos are smaller,** which pushes back the storage limit. A wrong crop that staff miss loses part of a receipt. The paper is the backstop, as in ADR 0015.
- **The yearly archive replaces ADR 0007's audit pack for the pilot.** It holds processed photos, not untouched originals, and adds `SHA256SUMS` and a `README`. ADR 0007 stays accepted for the MVP, where keeping originals is revisited (ADR 0015).
- **Rev. Proc. 97-22 isn't claimed.** Crinkl doesn't claim to make the firm's system compliant, and it doesn't tell the firm it may destroy paper under §7. The archive's index, checksums and the photo check help the firm meet those requirements if it chooses to.
- **Revisit** when the storage watch first warns, if R2 use nears 10 GB, if the firm wants a paid plan, or once the least-privilege credentials are in place (this record then gets a note).

## Notes
- **2026-12-08:** §7 is now quoted from the official Internal Revenue Bulletin (IRB 1997-13, irs.gov, page 11), instead of IRS FSA 200229011's restatement. Same two conditions; the decision is unchanged.
- **2026-12-08:** for Release 1 only, the follow-ups on decisions 3 and 4 move the R2 backup, the storage watch and the R2 restore drill to the MVP. Until then, these lines describe the MVP, not Release 1:
  - the Keys-rule departure in the header;
  - "when the storage watch first warns" (decision 1 and Revisit), which in Release 1 means the monthly check reaching 700 MB;
  - Consequences "Two copies", "Deletion lag" and the restore drill as a Release 1 item;
  - "The Worker is a new place holding the service-role key".

  The monthly exports also give the owner a copy of the archive, alongside the firm's own.
