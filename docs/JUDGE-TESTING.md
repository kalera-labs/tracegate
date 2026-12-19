# Testing TraceGate (≈10 minutes)

**Install link (Jira & Confluence — Production):** [Install TraceGate on your Atlassian Cloud site](https://developer.atlassian.com/console/install/37c69bb1-b8ff-4006-a0e4-f137601caf09?signature=AYABeDGWn9bksLdUwFjG%2BgNvq84AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBZPhod9X8w0iTATCQZP1e4QAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBqBZL8CJXYQnxykCAIBEIA79PAdkzDSpciq0ffhAF24cAH1GP2FnDGi4WYWmSFZep7PYolFb%2Bca2yb4eE%2BT1D9GF3jc8aNph6GaLSEAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH8qB5k9tVax1G0XEaDPQZhAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMemlltNZs6yMEYT5iAgEQgDv26aqk5ZdKZ%2FKLTzDwDRCiZ%2BcpSGnhMzJ6rLZLkIQVGoOxdFGtkZzd8rJuDH2v4CgQgxmkhXSwIl9dzQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARmw6HjOewEr0T2WWL30t8YAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyJPZtZS%2FvqjUsImiECARCAO4H5AnYeNMiSH2zXF6y6PPGWUAWquv17DKnwdmsVmVXGPIH5ahxhghjG6qidfFiKmP%2Bu38m4ufzm2nsAAgAAAAAMAAAQAAAAAAAAAAAAAAAAALZw%2B1okM5wTm6bgAyDstdn%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIbsZPomfcF%2B9TkMp9RO1tWVkoogqMAIbQAKlh8ETxpRtANOt4kqfdHqnlpK9%2F04kbywqQB9kVyVHEZ1D6gcWLxZGc%3D&product=jira&product=confluence)

**Source & MCP Skills:** `https://github.com/kalera-labs/tracegate`

**You need:** site administrator access on a single Atlassian Cloud site that has both Jira and Confluence. The production link installs TraceGate on both products. You can run the core demo in Jira without publishing a dossier to Confluence; publishing is optional. Use a **company-managed or team-managed Jira test project** you don't mind adding demo issues to.

## 1. Install & seed (2 min)
1. Open the install link above and install TraceGate on your site. Approve the requested scopes.
2. In a test project, open **Apps → TraceGate Audit Center** from the project sidebar.
3. Choose an industry preset (MedTech or Financial Services) and click **1-Click Seed Regulated Demo Workspace**.
   - This creates 3 issues labelled `tracegate-demo`: one **Validated** (FMEA and 2 evidence artifacts complete, awaiting independent SoD sign-off), one **Blocked** (S5×O4×D3 = RPN 60, HIGH, with no mitigation plan and no evidence), and one **Unassessed**.
   - Running it again does nothing if those issues already exist.
   - Expected: the Audit Center now shows readiness KPIs, the control traceability matrix and the blocked item.

## 2. Issue panel: risk and evidence (3 min)
1. Open the **Unassessed** demo issue. Find the **TraceGate Change Readiness** panel.
2. Map one or two controls and enter FMEA scores S=4, O=3, D=3. Expected: RPN 36 → **HIGH**.
3. Save without a mitigation plan. Expected: the score shows the missing-mitigation gap. Add a plan of at least 10 characters and save again. Expected: the FMEA pillar goes up.
4. Attach a validation evidence item (for example `OQ_TEST`). Expected: the item shows a SHA-256 digest and the evidence pillar goes up to 10/20. Because RPN 36 is **HIGH** (`HIGH`/`CRITICAL` changes with RPN ≥ 36 require at least **2 evidence items of distinct types**), attach a second item of a different type (for example `CI_PR_CHECK` or `SECURITY_SCAN`) to reach 20/20 and clear the evidence blocker.

## 3. Segregation of duties (2 min)
1. Create a new issue yourself, then score its FMEA in the panel.
2. On the **SoD & Sign-Off** tab, click **Approve Change Control (SoD Checked)**. Expected: **blocked**, because you are the creator. The check runs server-side.
3. Optional, with a second user: assign the issue to user B, then reassign it to someone else. Expected: user B is *still* blocked from approving, because the Jira changelog shows they held the issue earlier.
4. With an account that never touched the issue, sign-off succeeds and the SoD status is recorded on the approval.

## 4. Tamper-evident dossier (2 min)
1. On the Validated demo issue (or any assessed issue), click **Generate & Publish SHA-256 Dossier**. Optionally give a numeric Confluence space ID to publish a page. Expected: you get a dossier with a SHA-256 digest and a previous-digest link (the first one links to the genesis digest).
2. Generate a second dossier on another issue, then click **Verify Chain Integrity** in the panel or in the Audit Center. Expected: the chain is **valid**, and every digest has been recomputed and every link checked.

## 5. Rovo agent (1 min, if Rovo is enabled on your site)
Open Rovo chat, pick **TraceGate Readiness Assistant**, and ask:
- "Run a change-control audit on <ISSUE-KEY>": the agent calls `assess-change-control` and reports the score, RPN and blockers taken from tool output.
- "Can <user> approve <ISSUE-KEY>?": the agent calls `verify-segregation-of-duties`.

## What you should *not* see
- Any call to a non-Atlassian server. The app has no external egress permissions.
- Any claim that an issue is "compliant". TraceGate reports *readiness* and *evidence*. It does not certify anything.

## Running the tests locally
```bash
cd app && npm ci && npm run typecheck && npm test
```
