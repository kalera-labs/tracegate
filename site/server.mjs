import http from 'node:http';

const PORT = Number(process.env.PORT || 8080);

const CSS = `
  :root { color-scheme: light; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #172b4d; background: #f7f8f9; margin: 0; line-height: 1.6; }
  header { background: #0747a6; color: #fff; padding: 28px 20px; }
  header .wrap { max-width: 820px; margin: 0 auto; display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 12px; }
  header a { color: #deebff; text-decoration: none; margin-left: 16px; font-size: 14px; }
  header a:hover { text-decoration: underline; }
  main { max-width: 820px; margin: 32px auto; background: #fff; border: 1px solid #dfe1e6; border-radius: 8px; padding: 32px 36px; box-shadow: 0 1px 3px rgba(9,30,66,.08); }
  h1 { margin: 0; font-size: 24px; }
  h2 { margin-top: 28px; font-size: 18px; color: #0747a6; border-bottom: 1px solid #ebecf0; padding-bottom: 6px; }
  ul { padding-left: 20px; }
  li { margin: 6px 0; }
  .badge { display: inline-block; background: #e3fcef; color: #006644; font-weight: 600; font-size: 12px; padding: 3px 8px; border-radius: 4px; margin-bottom: 12px; }
  footer { max-width: 820px; margin: 20px auto 48px; text-align: center; color: #5e6c84; font-size: 13px; }
  footer a { color: #0747a6; }
`;

function layout(title, bodyHtml) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — TraceGate by Kalera AI</title>
  <style>${CSS}</style>
</head>
<body>
  <header>
    <div class="wrap">
      <h1><a href="/" style="margin:0;color:#fff;font-size:22px;">TraceGate</a></h1>
      <nav>
        <a href="/">Overview</a>
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms of Service</a>
        <a href="/support">Support</a>
      </nav>
    </div>
  </header>
  <main>${bodyHtml}</main>
  <footer>
    &copy; 2026 Kalera AI &middot; Built on Atlassian Forge (Runs on Atlassian &middot; Zero External Egress) &middot;
    <a href="mailto:luci@kalera.ai">luci@kalera.ai</a>
  </footer>
</body>
</html>`;
}

const PAGES = {
  '/': layout('Overview', `
    <span class="badge">Runs on Atlassian &middot; 100% Forge Hosted</span>
    <h2>TraceGate — Change-Control Readiness &amp; Audit Evidence for Jira &amp; Confluence</h2>
    <p>TraceGate is an Atlassian Forge application developed by <strong>Kalera AI</strong> for regulated engineering, QA, and compliance teams (21 CFR Part 11, ISO 13485, SOC 2, HIPAA, DORA).</p>
    <ul>
      <li><strong>Audit Readiness Engine:</strong> Automated 0–100 readiness scoring with FMEA RPN (1–125) risk classification.</li>
      <li><strong>Teamwork Graph Segregation of Duties (SoD):</strong> Verifies reviewer independence across Jira issue history and Atlassian Teamwork Graph teams.</li>
      <li><strong>Tamper-Evident SHA-256 Audit Dossiers:</strong> Compiles hash-chained evidence packs directly inside Jira and Confluence.</li>
      <li><strong>Rovo Agent &amp; MCP Tools:</strong> Native Rovo Readiness Assistant, skills, and MCP server tools running entirely on Atlassian Forge.</li>
    </ul>
    <p>All app compute and storage run strictly inside Atlassian Forge with <strong>zero external data egress</strong>.</p>
  `),
  '/privacy': layout('Privacy Policy', `
    <span class="badge">Effective Date: December 16, 2026</span>
    <h2>TraceGate Privacy Policy</h2>
    <p>This Privacy Policy explains how <strong>Kalera AI</strong> ("we", "us") handles data in the <strong>TraceGate</strong> Atlassian Forge application for Jira and Confluence.</p>

    <h2>1. Runs on Atlassian — Zero External Egress</h2>
    <p>TraceGate is built 100% on Atlassian Forge and is eligible for the <em>Runs on Atlassian</em> program. TraceGate declares <strong>no external egress permissions</strong> in its Forge manifest. All application logic executes on Atlassian-managed Forge compute, and all persisted data remains strictly inside Atlassian-managed Forge Hosted Storage (Key-Value Store) within your Atlassian site boundary.</p>
    <p>We do <strong>not</strong> transmit, copy, log, sell, or store customer Jira issues, Confluence pages, or personal data on any external servers operated by Kalera AI or third parties.</p>

    <h2>2. Data Processed &amp; Stored Inside Forge Storage</h2>
    <p>To deliver change-control readiness, Segregation of Duties checks, and audit dossiers, TraceGate reads Jira issues, Confluence SOP pages, and Atlassian Teamwork Graph relationships using authorized Forge APIs, and stores the following records strictly inside Forge Hosted Storage for your site:</p>
    <ul>
      <li>Change-control metadata: FMEA risk scores, mitigation plans, regulatory control IDs, validation evidence summaries, and SHA-256 dossier digests.</li>
      <li>Audit trail identifiers: Atlassian <code>accountId</code> values and approver <code>displayName</code> recorded when a user submits a change-control sign-off or generates an audit dossier.</li>
      <li>Project compliance configuration and registered Confluence SOP control mappings.</li>
    </ul>

    <h2>3. Data Retention &amp; Deletion</h2>
    <p>All data stored by TraceGate lives in Atlassian Forge Hosted Storage tied to your Atlassian site installation. When a site administrator uninstalls TraceGate, Atlassian manages lifecycle deletion of the app's Forge storage according to Atlassian's Forge Hosted Storage data lifecycle policies. Administrators or users may also request erasure or assistance regarding stored personal data by contacting <a href="mailto:luci@kalera.ai">luci@kalera.ai</a>.</p>

    <h2>4. Security &amp; Compliance</h2>
    <p>Because TraceGate executes exclusively within Atlassian Forge with no external network egress, data inherits Atlassian Forge's tenant isolation, encryption in transit and at rest, and data residency controls.</p>

    <h2>5. Contact</h2>
    <p>For privacy inquiries, GDPR/CCPA requests, or security questions, contact Kalera AI at <a href="mailto:luci@kalera.ai">luci@kalera.ai</a>.</p>
  `),
  '/terms': layout('Terms of Service', `
    <span class="badge">Effective Date: December 16, 2026</span>
    <h2>TraceGate Terms of Service</h2>
    <p>These Terms govern your installation and use of <strong>TraceGate</strong>, an Atlassian Forge application provided by <strong>Kalera AI</strong>.</p>
    <h2>1. Intended Use</h2>
    <p>TraceGate provides audit-evidence preparation, FMEA risk tracking, Segregation of Duties verification, and SHA-256 evidence dossier compilation inside Jira and Confluence. TraceGate is an engineering and QA readiness tool and does not constitute legal advice or formal regulatory certification.</p>
    <h2>2. Platform Dependency</h2>
    <p>TraceGate runs entirely on Atlassian Forge. Your use of Atlassian Jira, Confluence, Rovo, and Forge is governed by your agreements with Atlassian.</p>
    <h2>3. Warranty Disclaimer</h2>
    <p>TraceGate is provided "as is" without warranties of any kind, express or implied. Customers remain solely responsible for their regulatory compliance determinations, quality management systems, and release approvals.</p>
    <h2>4. Contact</h2>
    <p>Questions about these Terms may be directed to <a href="mailto:luci@kalera.ai">luci@kalera.ai</a>.</p>
  `),
  '/support': layout('Support', `
    <h2>TraceGate Support</h2>
    <p>Need help installing, configuring, or testing TraceGate on your Jira and Confluence Cloud site?</p>
    <ul>
      <li><strong>Email:</strong> <a href="mailto:luci@kalera.ai">luci@kalera.ai</a></li>
      <li><strong>Vendor:</strong> Kalera AI</li>
      <li><strong>Response Time:</strong> Within 1 business day</li>
    </ul>
  `),
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const html = PAGES[urlPath];
  if (html) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.end(html);
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  console.log(`tracegate-site listening on :${PORT}`);
});
