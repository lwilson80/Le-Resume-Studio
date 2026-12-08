# Le Resume Studio

An access-controlled, buildless Sites application. New visitors start with a blank master. Upload a readable resume file to save it automatically; the master has no manual editing fields. Clear Master Resume removes its prior information and current workspace. No applicant resume is bundled with the published app. Tailoring remains disabled until readable source text is available.

Existing browser-saved masters are preserved. When the master key is missing or corrupt, the app can recover a valid source snapshot from that same browser's saved applications and stores it independently. Clear Master Resume removes the saved master record and keeps only a content-free deletion flag so history cannot silently repopulate an intentionally cleared master. Sharing the Site link transfers neither the master nor saved history; users sharing one browser profile can access unprotected local data. Enable Privacy and password before leaving saved data on a shared device. A protected workspace starts locked on a new load.

The app runs locally in the visitor's browser. It uses a catalog of common job terms, detects named tools and explicitly stated skills, checks source evidence, prioritizes relevant bullets, and substitutes equivalent resume terminology. It does not use an AI API or fabricate missing qualifications. Keyword coverage is a diagnostic text overlap measure, not an ATS score.

Every tailored resume also generates a matching cover letter from supported job terms and accomplishments in that same resume. The cover letter can be edited and downloaded independently as Word, PDF, or plain text. Earlier saved versions receive a matching letter when opened. Resume edits regenerate the letter until the visitor customizes the letter; customized letter text is preserved.

The writing profile uses the perspective of a hiring manager and HR professional with more than twenty years of experience. This is a writing lens, not a claim of human review or additional applicant tenure. It prioritizes supported qualifications, relevant accomplishments, clear English, and the user's complete nine-category action-verb bank. Conservative English edits fix punctuation, repeated function words, selected wording errors, and degree-title grammar. Verb substitutions preserve responsibility; support work is not rewritten as leadership. Current roles retain present tense. Unrecognized openings and long sentences are flagged for review. These rules do not constitute a comprehensive grammar checker.

The resume and cover letter each earn a 10/10 keyword match when every detected job phrase appears with evidence from the master resume. Each phrase is checked independently. The keyword catalog finds terms in the posting, while a narrower wording list controls which equivalents can support them. For example, Excel alone supports Excel, and advanced Excel requires evidence of advanced proficiency. The Keywords panel shows the source passage for each phrase and lists gaps. Unsupported phrases stay in the score denominator, including after manual edits. Additional terms outside the posting are unscored. Employers apply their own screening criteria.

The master resume and up to ten tailored applications are saved on the visitor's device, including cover letters. Privacy and password encrypts these records in a local vault when enabled; otherwise they use ordinary localStorage. Sections 1 and 2 start blank on every app load, reload, browser restart, and browser back/forward restoration. Job title, company, job description, and additional keywords are cleared; preferences return to their defaults. Resume and cover letter previews remain empty until the visitor creates an application or explicitly opens a saved version. Job drafts are no longer persisted, and the legacy draft cache is removed. A reset also closes editors and save dialogs and invalidates pending generation/export results. The master resume and saved versions remain available from the sidebar. Word, PDF, and plain text exports use single-column layouts; PDF text is selectable.

Choose an export format, then use **Download file** to save from your browser’s download manager. **Choose a folder** opens the optional native picker in a supported browser. Its confirmation follows the file write and close. **Open download page** opens the selected document or ZIP in a new tab. When the tab cannot read the session snapshot, it requests that snapshot from the exact opener using a short-lived token and same-origin window messaging. The URL carries the token, and export data stays in the browser. The download tab can keep a session copy for refresh when storage is available.

Clear saved versions deletes each saved application as a whole, including its resume, cover letter, source snapshot, job description, and reviews, immediately on the button click. It removes the unprotected history key (with an empty-array fallback), or awaits an encrypted empty-history write when password protection is enabled, clears the in-memory list and current application, closes editors and prepared save dialogs, revokes download links, and resets the saved count to zero. Other open app tabs respond to the storage deletion so they cannot restore stale history. The master resume is retained. Storage deletion failures leave an explicit message and an enabled retry button instead of claiming success. Already downloaded files and separate download-page snapshots are outside the app's saved-version history.

Source modules are in `dist/`. Vendored `docx` and `pdf-lib` browser builds include their upstream licenses in `dist/vendor/`.

Validation uses `npm test` (149 passing checks). The checks include all nine export choices, transfers between app and browser contexts, save completion and cancellation, and download-manager fallback. ATS export validation uses the primary artifact runtime with `tests/ats-export-check.mjs` and the same vendored browser libraries as the app. `ATS_COMPATIBILITY.md` records rendered-document/text-extraction checks and verification limits.

Accessibility targets WCAG 2.2 AA. The app includes keyboard tabs, named dialogs with focus return, persistent screen-reader status messages, associated field errors, larger targets, revised contrast, relative text sizes, reflow rules, reduced motion and forced-color support. `ACCESSIBILITY.md` records the implemented improvements, automated checks and the browser/assistive-technology verification still needed before a conformance claim.

Browser/mobile improvements include safe-area spacing, keyboard viewport sizing, larger-text wrapping, Safari syntax fixes, optional native file sharing, selectable-text clipboard fallback, and a persistent notice when browser storage is unavailable. Word/PDF dependencies load on demand to keep the initial UI lighter. `BROWSER_COMPATIBILITY.md` records the capability fallbacks and the real-device verification still needed.

The vendored Nimbus Sans font programs keep PDF spacing consistent. Their original OpenType files and license are included alongside the extracted CFF assets.

The hosting manifest is `.openai/hosting.json`. Deploy through the Sites source workflow, save a Site version, and deploy it while preserving the current sharing audience.

All 46 requested ATS names are selectable. An ATS review checks resume content and explains the shared export format, with verified platform guidance for Greenhouse, Workable, Workday HiredScore (scope disclosed), and SAP SuccessFactors. Prepared downloads show the actual file size and applicable format/size warnings. The app does not integrate with these systems or guarantee acceptance.


## Documentation

These guides describe published version 25, reviewed December 1, 2026.

| Guide | PDF | Editable Word |
| --- | --- | --- |
| User tutorial | [PDF](docs/Le_Resume_Studio_User_Tutorial.pdf) | [Word](docs/Le_Resume_Studio_User_Tutorial.docx) |
| Developer guide | [PDF](docs/Le_Resume_Studio_Developer_Guide.pdf) | [Word](docs/Le_Resume_Studio_Developer_Guide.docx) |
| Web and mobile browsers | [PDF](docs/Le_Resume_Studio_Web_Mobile_Browser_Guide.pdf) | [Word](docs/Le_Resume_Studio_Web_Mobile_Browser_Guide.docx) |

## Run the source

Serve `dist/` with a static HTTP server. For example, from the repository root run `python3 -m http.server 8000 --directory dist`, then open `http://localhost:8000`. Python is only an optional development server; the app itself uses HTML, CSS, and JavaScript.

Run `npm test` with a recent Node.js release. There is no npm installation or build step for the browser app. Test fixtures use fictional contact details, employers, and schools and are not used as app defaults. No applicant master or saved browser history is included.

Production hosting remains configured in `.openai/hosting.json`; this repository transfer does not change the live Site audience or its deployment.


## Master resume upload — version 14

Master resume permits file upload only: DOCX, text-based PDF, UTF-8 TXT or RTF up to 10 MB (PDF: 30 pages). Any readable upload saves automatically, without required sections or applicant fields. Extracted text is read-only; correct the original file and upload again. Clear Master Resume removes the stored source, extracted text, file selection and current output, cancels pending imports, and stays blank after reopening. Saved versions are cleared separately. Errors preserve the previous source. Real-device and screen-reader upload checks remain pending.


## Formatting and privacy — version 15

Imports retain each final accomplishment within its job and preserve uploaded role/company/year heading order across preview, Word, PDF and TXT. Privacy and password provides opt-in AES-256-GCM protection of browser-local saved data, with a passphrase required after reopening. Without it, a shared browser profile can access saved records. Download links carry only temporary session-bound identifiers, not documents. Same-origin content restrictions and no-referrer metadata are present on both pages. Real browser, device and screen-reader verification remains pending.

## Upload-only source and formatting — version 16

Word and PDF uploads retain detected typography, supported section order and role/company/year headings. PDF uses compatible embedded font families. Complex tables, graphics, columns and exact original pagination are not reproduced. TXT and RTF use a single-column Arial 11-point template with 0.75-inch margins, consistent headings and action bullets. See [MIT resume checklist](https://capd.mit.edu/resources/resume-checklist/). The release passed 124 automated tests; real browser and ATS certification are not claimed.

## Unique upload filenames — version 20

Each successful master resume upload requires a unique filename within this browser master workspace. Comparisons normalize Unicode, trim surrounding whitespace and ignore capitalization. A duplicate is rejected before extraction and leaves the existing master intact. Rename revised files before uploading. Failed or canceled imports do not reserve names. Clear Master Resume deletes the master and its filename history, allowing a fresh upload. The history stays alongside the master in existing browser storage or the encrypted vault; no filename data is shared across users. Applicant names do not need to change.

The release passes 132 automated checks, including duplicate rejection, renamed replacements, failed retry, reopening and clearing filename history. Native Safari/mobile picker interactions remain unverified.

## Flexible master resume imports

Uploads need no name, professional summary, skills, specific section headings, complete job details or education fields. Short readable text is accepted. Unlabeled text is retained as summary content when structure is absent. Tailoring and downloads allow empty fields; cover letters omit role evidence when no accomplishments are available. Review extraction and output because missing facts cannot be inferred reliably. Supported file formats, readable-text and resource protections and unique filenames remain in effect.

Clear Master Resume empties the uploaded resume text, job description, extra keywords and copy-text boxes immediately on click, before awaiting the browser storage write. Saved application versions remain separate.


## Master resume review and deletion — version 20

The master dialog restores version 1 section grouping: contact details, professional summary, core competencies, expandable experience, technical skills and education. Upload remains the only way to change source content; displayed details and the original-text disclosure are read-only. Missing fields do not block upload.

Clear Master Resume immediately empties all source sections, original text, file selection, filename history and current workspace. The dialog stays open with an empty state. A blank marker replaces saved master data and prevents recovery from older application snapshots; protected storage writes the same blank master into the encrypted vault. Storage failures keep a clear retry available and report that persistence could not be confirmed. Master-clear storage events invalidate stale copies in other tabs. Saved application versions remain separately managed. The release passes 132 automated checks; native browser and assistive-technology review remains pending.


## Complete master removal and role sections — version 21

Clear Master Resume acts directly on the button click, without a native confirmation popup that an embedded browser may suppress. deleteStoredMaster removes the unprotected master key and retains only the boolean lw-resume-studio-master-cleared-v1 flag, so older saved applications cannot silently restore it. Protected storage receives a blank master snapshot. All master subsections, imported text, source filename, formatting and filename history are removed from the master; the file picker and current workspace clear. Failures remain retryable. The app reads source bytes transiently and cannot delete the original file on the user’s device. Saved application versions remain separate.

Every detected role renders as its own expanded semantic section under Experience, with a uniquely labeled heading, role, company, years and its own accomplishment bullets. Roles at the same company stay separate. The release passes 133 automated checks; native browser and assistive-technology testing remains pending.


## Every job and evidence based keyword alignment — version 22

Imports recognize combined two-line employment headings as well as three-line and inline headings. All parsed jobs remain in source order in both tailoring lengths, including low-relevance roles and jobs without bullets. auditEmploymentHistory checks original titles, companies and dates and blocks generation if any job is lost. The preview reports the retained count; users should compare the parsed Experience list with their original file because heuristic extraction cannot certify every layout.

Keyword support excludes recognized negated experience and learning goals, and comes from qualification fields rather than contact or employer names. Separate affirmative source evidence can support a skill. Summaries do not invent a professional title from shared job keywords. Source-supported employer wording targets 10/10; unsupported requirements remain gaps and lower the score. The diagnostic is not live ATS certification or a hiring guarantee. All 138 automated checks pass, including all-job exports in Word, PDF and TXT. Native device and screen-reader testing remains pending.

## Combined export and overall resume readiness in version 23

Choose Resume, Cover letter, or Both documents, then choose Word, PDF, or plain text. The individual resume downloads as `Le Resume Studio` with the selected extension. Both documents prepares `Le Resume Studio - Application.zip` with separate resume and cover letter files in the selected format. Open the ZIP and use the individual files for employer uploads. The applicant’s name remains in the documents.

The preview shows overall resume readiness alongside the keyword scores. The overall score allocates up to six points for detected phrases supported by the master and present in the output. Five content checks share the other four points. Full coverage and all five checks are required for 10/10. No overall score appears when the posting yields no keywords. The Writing review links to the Missouri State Career Center action verb guide.

All 143 automated checks passed. Chromium preview checks covered tailoring a fictional application, keyboard tab selection and focus return, and ZIP preparation in a desktop tab and a 320 CSS-pixel frame. Native Safari, mobile operating systems, and assistive technologies remain to be tested. The automated GitHub sync checks for published updates on the linked hourly schedule.

## Right-aligned employment dates and grouped roles in version 24

The import recognizes job titles with employment dates at the end of the same extracted line. One company heading can cover several dated positions. Each position keeps its title, company, dates, and source order. Wrapped accomplishment lines stay with their bullet. This fixes a PDF layout in which later jobs appeared as text under the first role.

A previously uploaded master can recover missing jobs from its saved source text on reload or when its password-protected workspace is unlocked. The recovery requires additional complete roles and checks that previously complete roles are still present. Generate a new application to use the corrected master. Both tailoring lengths and all three resume export formats retain the imported roles. All 146 automated tests passed, including a fictional two-page PDF with seven roles and stored-master recovery tests.

## Direct downloads and private browser handoff in version 25

The save dialog and download page provide Download file for Word, PDF, TXT, and ZIP. Choose a folder is optional. Folder cancellation or a failed write leaves Download file available.

The handoff uses a five-minute token and checks the sender, origin, and destination window. If storage is blocked, the new tab requests the snapshot while the app tab is open. Chromium preview checks completed PDF, Word, and plain-text downloads and downloaded the two-document ZIP from a storage-restricted frame. All 149 automated tests passed.

## Evidence for every scored phrase in version 26

The engine checks qualification fields separately and excludes recognized negations, learning goals, and applicant or employer metadata. Evidence for a certification names a held or earned credential. Focused tailoring restores an original accomplishment when it supplies a missing supported phrase. Both lengths retain every imported job, and reopened versions are rescored without regenerating saved documents.

All 154 automated checks passed. Chromium preview showed a complete 10/10 and a lower score for an unsupported proficiency, and downloaded the resume and cover letter in a Word ZIP. The keyword score covers detected phrases. Review experience duration, education status, and other hiring requirements separately.
