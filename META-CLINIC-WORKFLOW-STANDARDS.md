# Workflow standards and next-epic review

Reviewed September 8, 2026. This is architecture guidance, not clinical,
legal, privacy, security, or release approval. Only local synthetic use is
authorized. Research was delegated; the primary sources below were also
opened by the coordinating agent before this note was written.

## Implementation before clinic use

ONC's 2025 SAFER guides support structured self-assessment of EHR safety,
including system management and implementation. They explicitly state that
following their recommendations does not guarantee legal compliance.
[ONC System Management SAFER Guide](https://healthit.gov/wp-content/uploads/2025/06/SAFER-Guide-7.-System-Management.pdf)

Our design decision: an Omni implementer works with the clinic to choose its
tools, reviews the setup, and finalizes it before operational use. Clinic
administrators cannot change these choices. This is the user's selected
operating model, not a requirement imposed by ONC. We do not need a workflow
for taking inventory or other features away from an operating clinic.

## Shared forms before specialty copies

HL7 FHIR separates a form definition (`Questionnaire`) from answers
(`QuestionnaireResponse`). Definitions include question types, grouping,
answer constraints, and business versions. Responses capture answers and can
be checked against the referenced definition.
[FHIR R4 Questionnaire](https://hl7.org/fhir/R4/questionnaire.html),
[FHIR R4 QuestionnaireResponse](https://hl7.org/fhir/R4/questionnaireresponse.html)

Our proposed implementation: one shared form engine with immutable published
template versions and responses tied to the version used. Primary care and
behavioral health select different reviewed forms rather than receive copied
form systems. Preserve draft/completed response states and record ownership.
R4 is a published reference used here, not a claim that it is the latest FHIR
release or that meta_clinic has selected or implemented a FHIR interface.

## Behavioral health does not mean separate patient systems

HHS distinguishes separately maintained psychotherapy notes from other
mental-health records. Medication monitoring, treatment-plan summaries, and
other information in the medical record are not automatically psychotherapy
notes simply because a therapist or psychiatrist records them.
[HHS mental-health information guidance](https://www.hhs.gov/hipaa/for-professionals/faq/2088/does-hipaa-provide-extra-protections-mental-health-information-compared-other-health.html)

Our proposed architecture: reuse scheduling, patient identity, intake, and
ordinary care records. If a separately protected psychotherapy-note feature
is added, give it an explicit access/disclosure boundary and specialist review.
Do not grant access through a broad behavioral-health profile switch. This
note does not resolve other applicable privacy laws or clinic-specific rules.

## Next-epic recommendation

Review the relevant primary sources before each epic and again after it. First
finish integrated console verification and fix material findings before
specialty expansion. Existing clinic-context endpoints are bound to the current
practice and cannot safely act as a new-clinic picker. The explicit Omni
implementation console provides target-scoped access without membership
switching.

The console now has source implementation for empty draft clinic creation,
explicit targeting, duplicate-safe retries, and reused setup review/finalize
services without moving Omni's membership. Integrated acceptance is still
pending; the delivery record contains the check results.

The next useful setup work is target-bound locations and operating hours,
then staff/access setup and a realistic workflow rehearsal. Extract shared
domain services where needed instead of copying a clinic controller or
changing the implementer's membership. In particular, location details and
hours must save together or not at all; failed validation must not leave a
partial schedule. Readiness evidence is separate from configuration locking,
and recording evidence is not itself approval. The first shared intake
workflow should be exercised against an actual configured synthetic target.

Post-console source review confirms this order:

1. Configure the explicit target's locations and operating hours through one
   atomic save. Omni may remain a member of a different clinic; target access
   comes from implementation authority, not membership switching.
2. Configure the staff directory, then treat user accounts, memberships and
   access grants as a distinct security-sensitive step. A directory row is not
   proof that a person can safely sign in.
3. Rehearse the configured clinic's real work with synthetic records and record
   readiness evidence separately. Module locking, completed locations, tests
   and checklists do not grant go-live approval.

Location setup remains editable after module composition is finalized. The
fixed composition prevents a clinic from losing modules; it does not freeze
ordinary operating details such as hours, addresses or staff.

This recommendation is an engineering inference from the source and the
user's requirements. It is not an industry mandate or a completion claim.
