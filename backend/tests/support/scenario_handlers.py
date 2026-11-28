from app.schemas.analysis import (
    CommitmentCategory,
    CommitmentStatus,
    EvidenceType,
)


def northwind_script_handlers() -> dict:
    """Responses derived from fixture documents — not hardcoded inside production agents."""

    def extract(_user: str) -> dict:
        return {
            "commitments": [
                {
                    "commitment_id": "CMT-INT-4",
                    "title": "Four integrations live",
                    "description": "Deliver Salesforce, SAP, Shopify, HubSpot integrations.",
                    "category": CommitmentCategory.INTEGRATION.value,
                    "source_document": "proposal.pdf",
                    "source_pages": [1],
                    "evidence_snippet": "four third-party integrations",
                    "evidence_type": EvidenceType.FACT.value,
                    "confidence": "high",
                },
                {
                    "commitment_id": "CMT-TIME-12",
                    "title": "12 week delivery",
                    "description": "Production go-live within 12 weeks.",
                    "category": CommitmentCategory.DELIVERY.value,
                    "source_document": "proposal.pdf",
                    "source_pages": [1],
                    "evidence_snippet": "within 12 weeks",
                    "evidence_type": EvidenceType.FACT.value,
                    "confidence": "high",
                },
                {
                    "commitment_id": "CMT-AVAIL",
                    "title": "99.9% availability",
                    "description": "Monthly availability SLA 99.9%.",
                    "category": CommitmentCategory.AVAILABILITY.value,
                    "source_document": "proposal.pdf",
                    "source_pages": [1],
                    "evidence_snippet": "99.9% monthly availability",
                    "evidence_type": EvidenceType.FACT.value,
                    "confidence": "medium",
                },
                {
                    "commitment_id": "CMT-SEC",
                    "title": "SSO and MFA",
                    "description": "Corporate IdP SSO and MFA for all users.",
                    "category": CommitmentCategory.SECURITY.value,
                    "source_document": "proposal.pdf",
                    "source_pages": [1],
                    "evidence_snippet": "SSO and MFA",
                    "evidence_type": EvidenceType.FACT.value,
                    "confidence": "medium",
                },
            ]
        }

    def architecture(_user: str) -> dict:
        return {
            "findings": [
                {
                    "commitment_id": "CMT-INT-4",
                    "supports_commitment": False,
                    "summary": "Architecture documents three integrations; HubSpot deferred.",
                    "gaps": ["HubSpot connector absent from current architecture"],
                    "contradictions": [
                        "Proposal lists four integrations; architecture lists three"
                    ],
                    "evidence_refs": ["architecture.pdf p.1"],
                    "source_document": "architecture.pdf",
                    "source_pages": [1],
                    "missing_evidence": ["HubSpot integration design"],
                    "risk": "High integration scope risk",
                    "recommendation": "Align architecture or renegotiate commitment",
                },
                {
                    "commitment_id": "CMT-SEC",
                    "supports_commitment": False,
                    "summary": "MFA enforcement not documented in architecture.",
                    "gaps": ["MFA operational design"],
                    "contradictions": [],
                    "evidence_refs": ["architecture.pdf p.1"],
                    "source_document": "architecture.pdf",
                    "source_pages": [1],
                    "missing_evidence": ["MFA enforcement"],
                    "risk": "Security compliance gap",
                    "recommendation": "Add IdP/MFA design evidence",
                },
            ]
        }

    def engineering(_user: str) -> dict:
        return {
            "findings": [
                {
                    "commitment_id": "CMT-TIME-12",
                    "timeline_risk": "high",
                    "summary": "Engineering estimate is 18 weeks vs 12 week promise.",
                    "estimate_conflicts": ["18 weeks engineering vs 12 week client deadline"],
                    "scope_gaps": ["HubSpot work contingent on approval"],
                    "evidence_refs": ["engineering-estimate.pdf p.1"],
                    "source_document": "engineering-estimate.pdf",
                    "source_pages": [1],
                    "risks": ["Schedule slip"],
                    "recommendations": ["Re-baseline timeline with client"],
                    "disclaimer": "Based on supplied estimate only.",
                }
            ]
        }

    def dependencies(_user: str) -> dict:
        return {
            "findings": [
                {
                    "commitment_id": "CMT-INT-4",
                    "dependencies": [
                        {
                            "name": "HubSpot API access",
                            "status": "unconfirmed",
                            "blocker_risk": "high",
                            "notes": "HubSpot not in architecture; access unverified",
                            "source_document": "architecture.pdf",
                            "source_pages": [1],
                            "missing_information": ["Sandbox credentials"],
                            "recommended_action": "Confirm HubSpot API access",
                        }
                    ],
                    "summary": "Fourth integration dependencies unconfirmed.",
                    "open_questions": ["Is HubSpot API access granted?"],
                }
            ]
        }

    def audit(_user: str) -> dict:
        entries = [
            {
                "commitment_id": "CMT-INT-4",
                "title": "Four integrations live",
                "description": "Deliver Salesforce, SAP, Shopify, HubSpot integrations.",
                "source_document": "proposal.pdf",
                "source_pages": [1],
                "evidence_snippet": "four third-party integrations",
                "evidence_type": EvidenceType.FACT.value,
                "status": CommitmentStatus.PARTIALLY_SUPPORTED.value,
                "confidence": "high",
                "risk": "Fourth integration lacks architecture and dependency proof",
                "recommendation": "Renegotiate integration count or add design evidence",
                "assumptions": [],
                "audit_notes": "Challenged specialist optimism",
                "explanation": "Proposal promises four; architecture shows three.",
                "contradictory_evidence": ["architecture.pdf lists HubSpot as deferred"],
                "related_findings": [
                    "Architecture gap on HubSpot",
                    "Unconfirmed HubSpot API access",
                ],
            },
            {
                "commitment_id": "CMT-TIME-12",
                "title": "12 week delivery",
                "description": "Production go-live within 12 weeks.",
                "source_document": "proposal.pdf",
                "source_pages": [1],
                "evidence_snippet": "within 12 weeks",
                "evidence_type": EvidenceType.FACT.value,
                "status": CommitmentStatus.UNSUPPORTED.value,
                "confidence": "high",
                "risk": "Estimate exceeds promised timeline",
                "recommendation": "Revise delivery date or reduce scope",
                "assumptions": [],
                "audit_notes": "Engineering estimate conflicts with proposal",
                "explanation": "18 week estimate contradicts 12 week promise.",
                "contradictory_evidence": ["engineering-estimate.pdf: 18 weeks"],
                "related_findings": ["Engineering timeline_risk high"],
            },
            {
                "commitment_id": "CMT-AVAIL",
                "title": "99.9% availability",
                "description": "Monthly availability SLA 99.9%.",
                "source_document": "proposal.pdf",
                "source_pages": [1],
                "evidence_snippet": "99.9% monthly availability",
                "evidence_type": EvidenceType.FACT.value,
                "status": CommitmentStatus.UNVERIFIED.value,
                "confidence": "medium",
                "risk": "Single-region design without DR evidence",
                "recommendation": "Add HA/DR architecture evidence",
                "assumptions": [],
                "audit_notes": "Insufficient availability design documentation",
                "explanation": "Manual failover gap noted in architecture.",
                "contradictory_evidence": [],
                "related_findings": ["Single-region deployment"],
            },
            {
                "commitment_id": "CMT-SEC",
                "title": "SSO and MFA",
                "description": "Corporate IdP SSO and MFA for all users.",
                "source_document": "proposal.pdf",
                "source_pages": [1],
                "evidence_snippet": "SSO and MFA",
                "evidence_type": EvidenceType.FACT.value,
                "status": CommitmentStatus.PARTIALLY_SUPPORTED.value,
                "confidence": "medium",
                "risk": "MFA not evidenced in architecture",
                "recommendation": "Document IdP and MFA controls",
                "assumptions": [],
                "audit_notes": "Security commitment only partially documented",
                "explanation": "TLS/vault cited but MFA enforcement missing.",
                "contradictory_evidence": [],
                "related_findings": ["Architecture missing MFA details"],
            },
        ]
        return {"ledger": entries}

    return {
        "extract": extract,
        "architecture": architecture,
        "engineering": engineering,
        "dependencies": dependencies,
        "audit": audit,
    }