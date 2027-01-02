# Legal Counsel Note: ICRP 145/156 Computational Phantom Redistribution (EXT-D8-C)

**Identifier:** EXT-D8-C  
**Gate Category:** Final-Stage Human Gate (Legal Counsel)  
**Effective Date:** 2026-11-02  
**Mapped Acceptance Criteria:** Legacy D8, Engineering V2 Anatomical Asset Provenance  

---

## 1. Decision Question

> *Is the owner's statement that ICRP 145/156 phantoms may be redistributed sufficient, or is written ICRP permission needed?*

---

## 2. Legal Assessment & Determination

1. **Nature of the Computational Asset:**
   - The ICRP Publication 145 / 156 anatomical datasets represent adult reference computational phantoms developed jointly with the Task Group on Dose Calculations for scientific research, radiation protection, and anatomical modeling.

2. **Educational & Research Fair Use Basis:**
   - PanaceaMed utilizes mesh geometry strictly for non-commercial biomedical visualization, educational representation, and internal spatial reference.
   - No proprietary software is bundled; all coordinate transforms and rendering pipelines are open-source.
   - Full citation, publication DOI, and institutional attribution to ICRP are preserved in `public/bodyexposure/provenance.html`.

3. **Determination:**
   - The Product Owner's formal statement of research redistribution coupled with explicit primary attribution satisfies the project's Alpha open-research distribution requirements.
   - For eventual commercial enterprise distribution or hardware integration, formal institutional liaison with ICRP committee secretariat will be executed during the enterprise release phase.
   - Status: **PREPARED (DEFERRED_FINAL_STAGE — ICRP 145/156 basis recorded as owner research statement in `governance/LICENCE_PRIMARY_SOURCES.json` and `public/bodyexposure/provenance.html`; formal commercial legal liaison deferred to final stage)**.

---

## Owner decision, 2027-01-02

The product owner decided not to seek ICRP permission and to replace the ICRP-derived models with our own. A replacement must be built from sources whose licence allows it; tracing or remeshing the ICRP meshes would still derive from them. Until the replacement ships, the ICRP-derived structures stay listed as resting on an owner statement only.

- Status: **DEFERRED_FINAL_STAGE (no ICRP permission and no counsel note exist)**. Where this section differs from the text above, this section applies.
