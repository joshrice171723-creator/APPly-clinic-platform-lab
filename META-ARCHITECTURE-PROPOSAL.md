# meta_clinic: one app, different clinic types

Short architecture proposal — September 8, 2026.

## The main idea

Build one app with shared parts that different clinics can use. During
implementation, an Omni user selects the tools the clinic needs and leaves
the rest out of its setup.

**Setup rule:** an Omni user chooses those tools with the clinic during
implementation, before go-live. Clinic staff cannot change the selection.
Once setup is finalized, the clinic keeps its features. We are not building
workflows for removing features from a working clinic.

Think of it like a house:

- **Core:** the foundation every clinic needs.
- **Modules:** useful rooms, such as scheduling, billing, or inventory.
- **Clinic profiles:** a saved set of modules and rules for a clinic type.
- **Connections:** links to outside services, such as payments or text messages.

Keep the current Rails, PostgreSQL, and React app. Give its parts clear jobs and clear ways to work together. We do not need a full rewrite or a separate app for every specialty.

meta_clinic stays separate from the original app. It has its own code folder, database, and local services. This plan does not allow changes to the original app or reconnect outside services.

## How much is already built?

There is real working code to reuse, not just screens. But having code does not mean a whole feature is finished or ready for real clinics.

The earlier review checked 17 feature groups:

| Level found in the code | Feature groups |
| --- | --- |
| Substantial parts already built: 8 | Users and permissions, patient records, scheduling, billing, memberships/packages, patient portal, staff messaging, inventory |
| Partly built: 7 | Organizations/locations, SMS/email, documents/forms, signatures/consent, tasks, audit/security, reports |
| Not found in the inspected code: 2 | Recurring appointments and telehealth |

These counts are not a completion percentage. Scheduling and staff messaging are different sizes, and each still has limits.

Important limits:

- One staff account currently belongs to one practice. Working across practices needs more design.
- Scheduling currently books one clinician and one room. Group visits or chair-and-nurse booking need more work.
- Staff messaging is not the same as private patient messaging.
- Document records do not yet make a complete file upload and form system.
- Signing a clinical note is not a complete patient consent system.
- Payment connection code exists, but outside services remain disconnected.

## The first shared foundation is built

The first version supports primary-care and therapy profiles. It includes:

- A server-owned list of modules and supported profiles.
- Saved versions of each clinic's setup, with a record of changes.
- Checks for both staff permission and whether the module is enabled.
- Inventory that can be left off for a clinic that does not need it.
- Different appointment-length rules for different profiles.
- Appointments that keep their original rules when the clinic changes profiles.
- An admin screen showing modules, booking rules, and the effect of a proposed switch.
- A required reason for a switch, plus checks that reject an outdated save.

The server makes these decisions. Hiding a button is not enough to block access.

Earlier local tests, build checks, database checks, and browser checks passed for this first slice. Those results do not prove every clinic workflow works. They also do not prove outside services work or that the app is ready for real patient use.

The next job is making this an Omni-only setup process, with clear choices,
review, and a final step that locks the clinic's setup before use.

## What belongs in each layer?

| Layer | What belongs here |
| --- | --- |
| Always-on core | Login, clinic and location identity, patient identity, permissions, change history, saved setup versions, safe writes, and shared rules for dates and exact amounts |
| Optional shared modules | Scheduling, notes, observations, billing, memberships, inventory, forms, messaging, portal, reports, and future video visits |
| Clinic profiles | Which modules are on, visit rules, form templates, extra fields, labels, and screen choices |
| Outside connections | Separate links for payments, SMS, email, file storage, labs, or video |

A clinic profile should reuse patient records, billing, and inventory. It should not create its own copies of those systems.

Some features are shared by several clinic types without being required by all clinics. For example, inventory can serve both infusion and med spa clinics while staying off for therapy.

## What different clinics would use

These are proposed needs, not finished specialty packs or treatment guidance.

Every row uses the basic core above. The middle column lists shared modules the clinic would likely select. Specialty tools can also be shared later if another clinic needs them.

| Clinic type | Shared parts it would use | Specialty tools or rules |
| --- | --- | --- |
| Primary / cash-pay care | Scheduling, patient records, notes, billing, portal | Medical intake, visit templates, diagnosis and medication records, lab workflows |
| Therapy / behavioral health | Scheduling, notes, forms, billing, portal | Therapy notes with tighter access rules, recurring sessions, optional video visits |
| IV / infusion | Scheduling, observations, inventory, billing | Chair and nurse booking, infusion start/stop times, reaction records, products used |
| Med spa / aesthetics | Scheduling, forms, inventory, billing | Treatment areas, before/after photos, procedure consent, units of product used |
| Functional / integrative medicine | Forms, notes, lab history, memberships | Long intake forms, symptom tracking, supplements, nutrition and lifestyle plans |
| Longevity | Lab history, reports, goals, memberships | Biomarker trends, repeat assessments, long-term plans |
| Men's health | Scheduling, notes, labs, follow-ups, billing | Specialty intake, treatment tracking, and follow-up templates |

Turning on a specialty pack does not create prescribing, clinical, or data-access authority.

## How scheduling should be swappable

Keep one booking system for the shared work:

- Save the patient, time, clinician, and needed space.
- Check that the user can make the booking.
- Prevent bookings that conflict.
- Handle changes and cancellations safely.
- Avoid duplicate bookings when a request is repeated.

Let the clinic's rules decide visit length, buffers between visits, required space, and booking limits. Let its templates decide visit names and extra questions.

For example, primary care and therapy can use the same booking system with different visit lengths. A future infusion module may need several resources during different parts of a visit. Add that when needed; the current system does not already solve it.

Changing profiles must not silently change old appointments. Old records keep the rules used to create them. New work uses the new setup.

Recurring visits should be a later extension with clear rules for time zones, skipped visits, and changes to one visit versus the whole series.

## What to build before more clinic types

### 1. Give each module a clear contract

A contract is a short set of rules for how a module works with the app.

Each module should declare:

- Its name and version.
- Which other modules it needs.
- Which records and actions it owns.
- Which permissions it checks.
- How it handles history, exports, and setup before first use.

Start by wrapping the existing code. Do not move every file or build a huge plugin system first. New module code should arrive through a reviewed app update, not through downloaded code in a settings screen.

### 2. Finish setup before the clinic starts work

Only Omni users can select modules with the clinic. Clinic administrators
cannot do this on their own. Show the selected tools and booking rules before
the implementer saves them.

Check that required modules are selected together. Reject an outdated save.
Keep the clinic in setup until Omni finalizes it. Then lock the selection and
allow normal clinic work. A working clinic will not lose inventory or another
feature through its settings page.

### 3. Give modules a reliable way to share updates

For example, booking an appointment may need to create a reminder.

Save the booking and its reminder request together. If sending fails, keep track of it and retry safely. A retry must not create a second effect.

Build on the message queues already in the app. There is no need for a large new messaging platform now. Background jobs must check clinic ownership and allowed actions too.

### 4. Share forms and history without mixing everything together

Build versioned form templates and keep the exact version used for each response.

Let specialty modules own their extra records while linking to the same patient. Keep money, stock, permissions, and key record links in proper database fields.

Keep different kinds of consent separate. Permission to send a text is not permission to record a visit. A change in consent must not silently rewrite a past signature.

Exports must check access and preserve record history. Do not invent retention or deletion rules.

## Best build order

| Step | Work |
| --- | --- |
| Already started | Separate local app and database; two clinic profiles; module checks; versioned scheduling rules |
| Next | Complete Omni-only setup, module choices, review, and finalization before clinic use |
| First extension | Choose either therapy recurring visits or primary-care intake forms |
| After that | Test infusion resource booking or med spa photos and consent |
| Later | Add other clinic packs based on real needs |

Do not wait for every shared feature to be finished before trying one specialty. Also, do not start seven specialties before proving they can safely share the foundation.

## How we will check it

Keep normal tests for known examples. Use fast-check to generate many combinations of setup changes, bookings, and record updates.

Check that:

- A user cannot reach another clinic's records.
- Disabled modules reject direct requests, not just hide screens.
- Setup choices are reviewed before clinic work begins.
- Repeated requests do not create duplicate work.
- Money and stock amounts stay exact.
- Only Omni can change setup, and finalized clinics cannot lose features.

Use real local database tests for booking conflicts and browser tests for screen behavior. fast-check helps find edge cases, but it cannot replace those checks.

**Recommended next move:** finish Omni-only setup and finalization, then choose
one small specialty workflow that reuses the core. Keep all outside services
disconnected.
