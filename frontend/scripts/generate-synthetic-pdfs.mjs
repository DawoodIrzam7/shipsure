/**
 * Generates fictional PDF test pack for ShipSure demos.
 * Run: node scripts/generate-synthetic-pdfs.mjs
 */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "..", "public", "test-pdfs");
fs.mkdirSync(outDir, { recursive: true });

const docs = [
  {
    file: "01-Northwind-Client-RFP.pdf",
    pages: [
      "Northwind Health — Integration Platform RFP (Fictional)\n\nRequirements:\n- Four third-party integrations (Salesforce, SAP, Shopify, HubSpot)\n- Real-time data synchronization\n- Delivery within 12 weeks from contract signing\n- 99.9% monthly availability\n- SSO and MFA for all users",
      "Security & compliance:\n- SOC2-aligned controls\n- Encryption in transit and at rest\n\nAcceptance:\n- All four integrations operational in production\n- Load test report for peak season traffic",
    ],
  },
  {
    file: "02-Northwind-Proposal-SOW.pdf",
    pages: [
      "Proposal / Statement of Work — Apex Digital for Northwind\n\nWe commit to:\n- Deliver four certified integrations by week 12\n- Provide real-time sync between Salesforce, SAP, Shopify, and HubSpot\n- Meet 99.9% availability SLA\n- Implement SSO and MFA using corporate IdP",
      "Milestones:\n- Week 4: architecture sign-off\n- Week 8: UAT for integrations 1-3\n- Week 12: production launch including HubSpot connector",
    ],
  },
  {
    file: "03-Technical-Architecture.pdf",
    pages: [
      "Technical Architecture v1.2\n\nIntegration layer includes connectors for:\n1) Salesforce REST API\n2) SAP OData endpoint\n3) Shopify Admin API\n\nHubSpot connector is listed as future phase (not in current scope).\n\nSync pattern: event bus + nightly reconciliation job.",
      "Security design:\n- OAuth2 client credentials for Salesforce and Shopify\n- SAP credentials via secure vault (pending)\n- SSO via SAML to corporate IdP\n\nDeployment: single-region Kubernetes, manual failover documented as gap.",
    ],
  },
  {
    file: "04-Engineering-Estimate.pdf",
    pages: [
      "Engineering Estimate — Work Breakdown\n\nTotal duration: 18 weeks engineering effort\n- Integration scaffolding: 4 weeks\n- Salesforce + SAP + Shopify build: 8 weeks\n- HubSpot spike + build (if approved): 4 weeks\n- Hardening, monitoring, SSO/MFA: 2 weeks",
      "Assumptions:\n- HubSpot API sandbox access not yet granted\n- SAP endpoints available in QA by week 3\n- Client provides IdP metadata by week 2",
    ],
  },
  {
    file: "05-Project-Change-Notice.pdf",
    pages: [
      "Project Change Notice #CN-014\n\nClient requests adding a fifth integration: Microsoft Dynamics 365.\nRequested go-live remains week 12.\n\nImpact areas: integration architecture, credentials, testing window, SLA evidence.",
    ],
  },
];

function writePdf(fileName, pages) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(outDir, fileName);
    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    pages.forEach((text, idx) => {
      if (idx > 0) doc.addPage();
      doc.fontSize(11).text(text, { align: "left" });
    });
    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

for (const d of docs) {
  await writePdf(d.file, d.pages);
  console.log("Wrote", d.file);
}

console.log("\nSynthetic PDFs ready in public/test-pdfs/");