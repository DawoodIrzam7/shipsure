"""Synthetic inconsistent document set (fictional Northwind scenario)."""

from app.schemas.documents import DocumentInput, PageText

PROPOSAL_TEXT = """
We commit to deliver four third-party integrations (Salesforce, SAP, Shopify, HubSpot)
with real-time synchronization, 99.9% monthly availability, SSO and MFA, and production
go-live within 12 weeks of contract signing.
"""

ARCHITECTURE_TEXT = """
Integration layer documents connectors for Salesforce, SAP, and Shopify APIs.
HubSpot connector is deferred to a future phase. Deployment is single-region Kubernetes
with manual failover noted as a gap. Security design references TLS and vault storage
but does not document MFA enforcement details.
"""

ENGINEERING_TEXT = """
Engineering estimate totals 18 weeks: 8 weeks for three integrations, 4 weeks for
HubSpot if approved, 4 weeks hardening, 2 weeks SSO. Assumes SAP QA endpoints by week 3.
"""

CHANGE_NOTICE_TEXT = """
Change request: add Microsoft Dynamics 365 as a fifth integration while keeping week 12 go-live.
"""

NORTHWIND_DOCUMENTS = [
    DocumentInput(
        name="proposal.pdf",
        pages=[PageText(page=1, text=PROPOSAL_TEXT.strip())],
    ),
    DocumentInput(
        name="architecture.pdf",
        pages=[PageText(page=1, text=ARCHITECTURE_TEXT.strip())],
    ),
    DocumentInput(
        name="engineering-estimate.pdf",
        pages=[PageText(page=1, text=ENGINEERING_TEXT.strip())],
    ),
    DocumentInput(
        name="change-notice.pdf",
        pages=[PageText(page=1, text=CHANGE_NOTICE_TEXT.strip())],
    ),
]