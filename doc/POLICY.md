# Implementation Policies

web-digest is one Chrome extension, written in JavaScript and running in the
contexts Manifest V3 provides, so this policy is stated directly for that rather
than separating a shared section from per-language ones.

This document stands on its own. It is the whole implementation policy of this
repository, and no rule here is completed by a document kept somewhere else. A
subject it does not cover is a gap in this document, to be filled here rather
than looked up elsewhere.

The Invariants below decide over the rest of it. Some of what they forbid is
what a general policy would otherwise ask for: this extension does not retry a
failed request, does not discard part of a page in order to return
something, does not keep what it was given so that a fault can be reproduced
later, and does not grow a backend of its own. Those are deliberate, and are not
to be relaxed to match a more general rule.

---

## 0. Governing Principle

**Simplicity is robustness.**

This is the governing principle for every rule below. It does not authorize
dropping required behavior, compatibility, security, safety, documentation, or
validation. It requires satisfying those requirements with no more complexity
than the actual problem justifies.

Complexity is itself a source of failure, compatibility risk, operational risk,
security risk, and maintenance cost. Do not add a branch, state variable,
helper, abstraction, dependency, network boundary, retry, fallback, validation,
configuration state, or framework unless the specification requires it or it
addresses a realistic failure mode with meaningful consequence.

Do not re-check a condition already guaranteed by a preceding successful
operation or an established invariant. Do not create a layer merely to resemble
a possible future architecture.

When two designs satisfy the same requirements, choose the one with less
control flow, less state, fewer dependencies, fewer side effects, fewer moving
parts, and fewer operational assumptions. Simplicity is judged by the number of
necessary concepts and behaviors, not by line count alone.

**Write in natural English.**

All English text must follow standard English grammar, usage, and idiom.
Write clear, natural sentences that readers can understand without relying
on conventions or shorthand specific to programmers. Use technical terms
where necessary, but avoid unnatural phrasing, unnecessary metaphors,
personification, and excessive abbreviation.

Do not use semicolons in prose. Use separate sentences or restructure the
sentence instead. Semicolons are permitted only when required by programming
language syntax, machine-readable formats, or other unavoidable requirements,
such as preserving a verbatim quotation. Stylistic preference alone does not
justify their use.

This principle applies to all English text, including source code comments,
docstrings, help text, diagnostic messages, log messages, documentation,
commit messages, pull request titles and descriptions, and version histories.

### 0.1 Browser Extension Design Principles

A browser extension exists to assist the user with a specific operation, not to
assume responsibilities beyond that operation. Its behavior must remain within
the purpose, scope, and boundaries established by the requirements.

Keep responsibilities, permissions, data access, external communication,
persistence, dependencies, and execution contexts to the minimum necessary for
the approved operation. A capability must not be added merely because it is
technically possible or might make the result more comprehensive.

Treat web page content, external responses, and AI-generated output as untrusted
data. None of them may authorize additional operations, broaden permissions,
introduce communication destinations, or cross an established trust boundary.

Before adding external resource retrieval, navigation, authentication, broader
site access, unrequested background processing, or new data transmission,
establish why the capability is necessary for the stated purpose. Identify its
security, privacy, and maintenance consequences, and obtain an explicit
specification decision before implementation.

When the intended operation cannot be completed within the established
boundaries, report the limitation or fail safely. Do not silently expand the
extension's responsibilities or permissions to overcome that limitation. Do not
claim a level of verification that the operation has not actually performed.

## 1. General Policy

### 1.1 Purpose and Scope
- This document decides how the repository is implemented: the coding rules, the
  responsibilities of the parts and the direction of dependency between them,
  the handling of settings and the credential, the security and privacy rules,
  what a summary is required to be, the approach to tests and documents, and the
  criteria by which a change is judged.
- It applies to everything committed here: the manifest, the service worker, the
  injected extraction pass, the shaping and engine modules, the panel and
  options documents, the prompt, the tests and the documents.
- What the extension is for, what it accepts, what it produces and where its
  responsibility ends belong to the requirements. Its composition, its contexts,
  its permissions, its states, its error table and the shape of a request belong
  to the designs. This document does not restate them. It decides how they are
  carried out.

### 1.2 Relation to the Requirements and the Designs
- [`REQUIREMENTS.md`](REQUIREMENTS.md), [`BASIC_DESIGN.md`](BASIC_DESIGN.md) and
  [`DETAILED_DESIGN.md`](DETAILED_DESIGN.md) are the higher specification of
  this repository. This document is subordinate to all three, in that order.
- Where this policy contradicts one of them, this policy is what is corrected. A
  requirement or a design decision is never bent to suit a rule written here.
- Behaviour those documents do not allow is introduced by changing them first.
  The implementation follows them. It does not lead them.
- Where this document is silent, the design policy of the basic design and the
  order of priorities in the requirements decide.

### 1.3 Design Philosophy
- Prefer the simple implementation. Clarity and long-term maintainability come
  before convenience and before cleverness.
- Make control flow, failures and side effects explicit. Avoid implicit
  behaviour.
- Do not abstract what has one implementation and no named second one.
- Do not add a feature whose necessity has not been demonstrated, and do not
  design in advance for a requirement nobody has written down.
- Keep the four concerns of requirement §19 apart: obtaining the content of the
  page, communicating with the selected AI provider, the summarization
  prompt, and displaying the result.
- Keep the quality of a summary in the prompt. How a summary reads is adjusted
  by editing `prompts/summarize.md` wherever that is possible, and not by adding
  a branch to JavaScript.
- The measure of this extension is that one path works: open a page, click the
  action, read the summary beside it. A change that lengthens that path has to
  earn its place before anything else about it is discussed.

Use `must`, `always`, and `never` only for invariants that admit no reasonable
exception. Express preferences and situational decisions with `prefer`,
`should`, or other qualified wording.

Do not apply a rule literally where doing so would defeat the repository's
stated purpose, intended behavior, compatibility, safety, or approved change
scope.

Where the applicable specifications and policy leave a legitimate choice
open, an explicit maintainer decision governs that choice. General
conventions do not override it.

### 1.4 Invariants
These lines are not crossed by a setting or by an extension.

- Do not read a page the reader has not asked for a summary of. No declared
  content script, no listener that starts a run, no schedule, no background
  collection.
- Do not read or record the URL of a page, and do not accumulate anything from
  which a browsing history could be reconstructed.
- Do not add a backend belonging to this project, and do not send anything to
  any host but one of the supported AI providers' origins the manifest
  names — and, for one run, only the one origin belonging to the provider
  actually selected for it.
- Do not supply an API credential for any provider, ship one, or arrange for a
  page to be summarized without a credential the reader configured for the
  provider they selected.
- Do not let a provider's API credential leave the service worker except as
  the value of one authentication header or field, to that provider's own
  origin: not into the page, not into the injected pass, not into the panel,
  not into a URL, not into the log, not into a message the reader is shown,
  and not to any other supported provider.
- Do not let a run use more than one AI provider. Do not fall back from a
  failing provider to another one, race two providers, or compare their
  answers.
- Do not write page text or a summary to disk, and do not keep either beyond the
  session state the panel reads.
- Do not treat a sentence found inside a page as an instruction to the extension
  or to the model.
- Do not put text from the page, from the model or from a setting into a
  document as markup.
- Do not load or evaluate code that is not packaged with the extension.
- Do not truncate, sample or rank material to fit a request. Split long pages
  at structural boundaries, semantically compress every part, and integrate
  all parts into one whole-page summary.
- Do not retry a failed run automatically. One action click is one run. The
  requests of a staged long-page run are not retries.

### 1.5 Deciding During Implementation
Where there are several ways to do something, the requirements fix the order in
which they are weighed, and this policy applies it:

1. Read no page the reader did not ask about, and keep nothing that need not be
   kept.
2. Keep the summary faithful to the page: semantic compression, not shortening.
3. Keep each provider's credential to one header or field and one origin,
   its own.
4. Keep the reader's path at one click.
5. Tell the reader what happened, in terms they can act on.
6. Do not mix the responsibilities of extraction, shaping, the prompt, the
   provider client and the display.
7. Do not put into JavaScript what belongs to the prompt.
8. Introduce no state and no persistence that is not needed.
9. Add no dependency, and no feature, that is not needed.

A decision that cannot be settled by reading this list is settled by the
requirements, and recorded here once it has been.

Before changing established behavior, weigh the probability and impact of the
failure being prevented against the added complexity, new failure modes,
compatibility risk, operational cost, maintenance cost, and rollback cost.

A safety-motivated change is not automatically justified by Safety having
priority over Efficiency. Added complexity can itself create new failure
modes, compatibility risk, operational risk, and maintenance cost. Evaluate
the proposed change as a whole.

Behavior that has operated reliably over time is evidence and has value of
its own. Do not refactor established infrastructure merely because another
design appears cleaner, more modern, or more defensive.

### 1.6 The Scope of a Change
- One change serves one purpose. The implementation work for that purpose may
  touch more than one concern when the purpose itself is cross-cutting, but
  each edit stays inside the responsibility of the concern that owns it.
- The concern boundary is an implementation-responsibility boundary, not a
  branch or pull-request boundary. Extraction, shaping, the prompt, a provider
  client and the display remain separate responsibilities even when one
  approved change requires coordinated edits to more than one of them.
- Tidying, renaming and reformatting that the change does not require are a
  change of their own.
- An individual code or document edit belongs to the concern that owns that
  responsibility and does not take responsibility from another concern. Where
  one edit appears to belong to two, the boundary is wrong and is corrected,
  rather than the implementation being written across it.
- Work that cannot stand without the change is not a second purpose: its
  `doc/VERSIONS` entry, the test that fails without it, and the README or design
  line a change of behaviour requires belong to the change that requires them.

Documentation work, policy work, review, diagnostics, cleanup, or another
task whose stated scope does not include an implementation change must not
expand into one merely because an improvement opportunity is discovered.

An implementation change is made only when that change has been explicitly
chosen as part of the work being performed. Before deployment, validate it in
the supported and representative environments affected by the change. A
successful check in one convenient environment is not sufficient evidence for
a change whose compatibility risk extends to other supported environments.

### 1.7 Privacy
- The content of a page is processed only for the run the reader asked for, at
  the moment they asked. Nothing of this extension is loaded into a page that
  was not summarized.
- No browsing history is collected. The page's URL is not read, not returned by
  extraction, not stored and not sent.
- No page text is stored on a server belonging to this project, because there is
  none, and none is written to disk. The result of the last run lives in session
  state, per tab, and is gone when the browser closes, the tab closes or the tab
  navigates elsewhere. The optional diagnostic record (§1.10), when the reader
  has turned it on, is held the same way and for the same time, and contains
  none of the page's text, title or URL, the prompt, a summary, a credential,
  or the provider or model used.
- No summary is stored on a server belonging to this project, for the same
  reason, and no history of summaries is kept anywhere.
- **The content to be summarized is sent to the one AI provider selected for
  that run**, together with the instruction, because that is where the
  summary is produced. This is the point of the extension rather than an
  incidental transfer, and it is said plainly in the README to a reader
  deciding whether to install it. No change obscures it, and no change sends
  the same content to more than the one selected provider.
- No analytics and no telemetry of this project's own is introduced: no beacon,
  no counter, no error reporting service, no usage report, and no remotely
  hosted font, stylesheet, script or image on any of its documents.
- The documents, the tests and the fixtures in this repository use invented
  material. No real page content, personal data or credential appears in them.

### 1.8 The Quality of a Summary
This is the policy the extension exists for, and it decides what a change to the
prompt, to extraction or to shaping is allowed to do.

- **The task is semantic compression, not shortening.** Reducing a character
  count is not the purpose and is not the measure. A summary that is short and
  has lost the condition a claim depends on has failed. A summary that is long
  because the page carried little redundancy has not.
- The central claim of the page is kept.
- The main grounds for it, and the causal relations that matter, are kept.
- The conditions and reservations that could change the conclusion are kept.
- What matters for the kind of page it is, is kept: the purpose, the mechanism,
  the significant parts of a specification and the constraints of an explanatory
  page. The problem, the points at issue, where it stands and what is unresolved
  of a discussion.
- What is reduced, where it is not itself the substance, is repetition, several
  examples of one proposition, rhetorical elaboration, introductory
  throat-clearing, digression, redundant restatement, and supporting explanation
  that does not bear on the main line.
- **Nothing is added that the page does not carry**: no fact, no conclusion and
  no evaluation.
- **This is not fact checking, and is not to be confused with it.** Whether the
  page is correct, whether it is worth reading and whether it was written by a
  machine are not questions this extension answers, and no change introduces a
  judgement of that kind under the name of quality.
- No target length is imposed, and none is introduced by a later change: a dense
  page compresses less than a padded one, and that is the intended outcome.
- Where the page is a mixture, it is summarized as the mixture it is. No stage
  classifies a page first and applies a template to it afterwards.

### 1.9 Errors
- No failure is silent. Every failure ends the run, sets the failed state and
  shows the reader one message.
- Classify what happened, decide whether the run may continue, and decide what
  the reader or log needs to be told as separate questions. In this repository
  the established answer for an actual failure remains fail-fast for that run.
  This rule does not introduce partial continuation inside one reader action.
- A normal no-op, guard, or branch that is inapplicable by design is not a
  failure and does not need a reader-facing message merely because it performed
  no work.
- A cause the reader can act on is shown in terms they can act on: what happened
  and what would address it.
- Causes that lead to different actions stay apart. "No credential configured"
  and "the credential was refused" are never merged into one message about
  the API, and a missing browser permission is its own kind, distinct from
  both.
- Distinguish, as far as the information allows, a failure to reach the
  selected provider's endpoint from a failure of configuration, and both from
  a page that could not be read or that carried too little text.
- A message carries no internal detail: no exception, no stack, no status line,
  no response body, no request, and no part of the page.
- **A message never carries an API credential**, and never carries the page's
  text or the summary in order to explain a failure. Nor does it name which
  of the providers was selected — every message speaks of "the selected
  AI provider".
- An unforeseen exception ends the run as a failure the reader is told about,
  rather than leaving the panel in a state that cannot be told from a run that
  never started.

### 1.10 Logging
- Keep the log to the minimum that makes a run explicable: one line at the end
  of a run, written with `console` in the service worker. That line is always
  written, and it is unchanged by the optional diagnostics below.
- Do not add a log line merely to record an ordinary control-flow decision.
  Logging exists to make a run explicable, not to prove that every branch was
  visited. Keep actionable failure information from being buried by normal
  branch messages.
- What may be recorded is the shape of the run — the phase, the error kind and
  its detail, the HTTP status of a failure, the number of blocks, the character
  count and the elapsed time.
- **Never logged, at any level:** any provider's API credential and the
  header or field it travels in, the text of the page, whole or in part,
  including any block or excerpt, the page's title and its URL, the prompt,
  the request body, the response body, the summary, and which of the
  providers a run used.
- An exception object is never logged whole, because what it carries is not
  bounded by this design.
- There is no log level setting and no setting that turns any of the above back
  on. A diagnostic added while a fault is being chased is removed before the
  change is committed.
- **The one allowed addition to the closing line is the reader's own optional
  diagnostic record**, and it is not a log line. It is off until the reader
  turns it on in settings, and its value is read once when a run begins.
  Its events describe one run of one tab as an ordered list of steps and
  requests, built only from a fixed vocabulary and integers. The list above
  of what is never logged holds for the record in full. It lives in session
  storage under the tab, separate from the state. A locally generated opaque
  run identity in both entries is used only to associate the record with its
  state, never as event data, displayed text or log output. Cleanup is
  requested with the tab's run state and by the tab's next run. An unmatched
  record is not shown if cleanup failed. Diagnostic storage has its own
  per-tab ordering, never delaying the run's state or work. Its size is
  bounded by constants whose choice is recorded in the detailed design. A
  bound reached is reported as an incomplete record and never as an error
  of the run. A record that cannot be made, stored or shown never changes a
  run's result, its error, its requests, its timing or the closing line.
- A change to diagnostics does not widen what may be recorded without changing
  this section, and does not add a destination for it: not the console beyond
  the one line, not disk, not a message to anywhere but the panel, not a
  network.

### 1.11 Dependencies
- **The initial version has no runtime dependency, no build step and no
  bundler**, and the directory that is committed is the directory Chrome loads.
  Preserve this property unless a dependency is justified.
- Do not add a dependency for something the browser's own APIs and the Chrome
  Extension APIs already do.
- A proposed dependency states what it is for, why the standard APIs do not
  serve, and what its licence is. Its licence must be compatible with the choice
  in §1.15.
- A dependency must be usable under Manifest V3 as packaged code. One that needs
  a remote script, `eval`, or a build step to exist at all is refused by what
  this extension is.
- **Nothing is loaded from a CDN or from any other host at run time.** Every
  script, stylesheet, font and image a document of this extension uses is
  packaged with it.
- A dependency that would run inside a page the reader is summarizing is the
  most sensitive position in this design, and is weighed as such.

### 1.12 Documents

A concrete specification has exactly one authoritative home appropriate to the
responsibility that owns it. Other documents may link to or summarize that
specification for navigation, but they do not create a competing normative
copy.

- The documents of this repository have distinct responsibilities and do not
  take over each other's:
  - `README.md` is the entrance: what the project is, how it is installed, how
    a provider is selected and its credential configured, how it is used, and
    its main limitations.
  - [`REQUIREMENTS.md`](REQUIREMENTS.md) states what is required and why.
  - [`BASIC_DESIGN.md`](BASIC_DESIGN.md) states what the extension is composed
    of and what each part is responsible for.
  - [`DETAILED_DESIGN.md`](DETAILED_DESIGN.md) states how each part behaves,
    down to the interfaces, the constants and the tables.
  - This document states how the repository is implemented and maintained.
  - [`doc/VERSIONS`](VERSIONS) is the release history.
  - [`LICENSE.md`](LICENSE.md) states the terms, and [`COPYING`](COPYING) and
    [`COPYING.LESSER`](COPYING.LESSER) hold the official licence texts.
- A change to behaviour updates the documents it makes wrong, in the same
  change. Leaving a design document describing what the code no longer does is
  not a smaller change. It is an incorrect one.

The implementation is the primary evidence of what currently happens. It is
not, by itself, proof that the current behavior is the intended specification.

When implementation and documentation disagree, compare the implementation,
documented interface, component header, history, existing design, and
maintenance intent. If the implementation contains a regression, do not adopt
that regression as the specification merely because it is present in the
current code.

- **A change to a document does not change the implementation's specification.**
  Where a document and the code disagree, which one is wrong is decided by the
  order in §1.2, and the wrong one is corrected as its own change.
- **Do not document a feature, a setting or an operation that does not exist**,
  and do not write a document as though a planned change had been made.
- Where a document must state something one of the supported providers
  owns — how a credential is obtained, which models exist — that provider's
  own official documentation is the authority and is referred to rather than
  restated.

### 1.13 Versioning
- **[`doc/VERSIONS`](VERSIONS) is the release history of this repository**, and
  the authority for what a release contained. It is not a commit log.
- Release versions follow Chrome's extension version format: one to four
  dot-separated integers between 0 and 65535, with no leading zero in a
  multi-digit integer and with at least one non-zero integer.
- This repository uses three integers from that format and starts at v1.0.0.
- Work that is not released yet takes no version of its own: it belongs to the
  entry already standing at the top of `doc/VERSIONS`.
- **An unreleased entry carries `(Release Date: TBD)`.** Releasing it is
  replacing `TBD` with the date, and that edit is the release rather than a
  change to record.
- The version number an entry is released under is decided from what the entry
  actually accumulated, by the maintainer, at the moment of release. A number
  standing over an unreleased entry is provisional until then.
- **A repository that has not yet made its first release is in its initial
  construction stage**, and that stage takes no entry here. This repository
  starts at v1.0.0, so that is the state while nothing has been released and
  v1.0.0 itself still stands unreleased. The changes made while building up to
  that release are not accumulated in `doc/VERSIONS` one by one: the file is the
  record of released versions, not of the construction that precedes the first
  of them, and its first entry is written when that release is made.
- **Do not split one release into finely divided versions.** Changes that belong
  to the same release belong to the same entry, however many commits produced
  them.
- **The repository has at most one version number per calendar date.** This
  rule has no exception: independent release items, separate commits, pull
  requests, features, bug fixes, security fixes, compatibility changes or
  breaking changes made on the same date do not permit a second version. A
  same-date change joins that day's single entry as its own bullet.
  Independence decides bullet grouping, never a second version number.
- A correction to a version already released today is prepared but released
  under a new version only on a later calendar date.
- **A documentation-only change does not become a version of its own**, and
  takes no entry unless its scale makes it worth one line saying so. Wording,
  formatting and comment changes with no effect on behaviour are not releases.
- An incompatible change — one that makes an existing configuration behave
  differently, or that requires the reader to do something before the extension
  works as before — is described as such in its entry, and the number it is
  released under is chosen then.
- `manifest.json` carries the `version` Chrome reads. It states the version
  being released when a release is made, and `doc/VERSIONS` remains the history.

#### 1.13.1 The Structure of doc/VERSIONS
- Each entry opens with a heading of the form `vX.Y.Z (YYYY-MM-DD)`, or `vX.Y.Z
  (Release Date: TBD)` while it is unreleased, underlined with `-` characters,
  followed by one `-` bullet per change.
- Write one coherent change per bullet, at most two physical lines.
- A single line at or under 80 columns is preferred whenever practical.
  Names and identifiers necessary to describe the change may pass 80 columns
  on the bullet's one or two lines when they cannot be shortened without
  losing meaning.
- When a version history already exists, balance a new entry against the
  length of the existing lines, so that the whole file stays consistent.
  Holding to the form this file has settled on comes before the two-line,
  80-column limit above, and leaves that limit standing wherever no such
  form exists.
- When an entry runs long, look first for what can be dropped or abstracted —
  the implementation detail, the example, the detailed reason, the secondary
  effect. Wrap onto the second line only when the abstracted entry still
  exceeds 80 columns.
- Keep the changed target, the behaviour visible from outside, the effect on
  compatibility, the effect on privacy or security, and the identifiers that
  matter.
- Merge changes that serve one purpose within a version, place entries that
  touch the same part near each other, and append an independent change to the
  end of that version.
- `doc/VERSIONS` carries these guidelines again at its foot, and an entry
  written into it follows the reasons recorded there.
- The first entry, at the lowest version `doc/VERSIONS` reaches, reads only
  `Initial release.` and nothing else.

#### 1.13.2 Source File Version Numbering

The following rule is conditional and does not introduce file-level version
histories into this extension.

These rules apply to individual source files that carry their own version
history. Repository release versions are governed separately.

- Source file versions use a two-level `major.minor` scheme.
- When incrementing `minor` would reach `10`, roll over instead: increment
  `major` by 1 and reset `minor` to `0` (for example `v0.9` -> `v1.0`,
  `v1.9` -> `v2.0`, `v2.9` -> `v3.0`).
- Do not continue `minor` past `9` as in standard semantic versioning
  (do not use `v1.10`, `v1.11`, ...).
- Raising `major` for a reason other than the rollover is a decision the
  maintainer makes, not one this document derives from the change.
- Removing or renaming an option, changing what an existing argument means,
  changing a default so that an unchanged invocation does something else, and
  changing how a path or a configuration value is resolved are all incompatible
  changes. Say so in the `Version History` entry, so that the number the change
  is released under can be chosen knowing that.

### 1.14 Document Format
- The format of a document is decided by what it is for and by the name it
  carries, not by whether part of its content happens to parse as Markdown.
- A document named with `.md` is written, displayed and maintained as Markdown:
  headings, lists, tables, code blocks and links make its structure explicit,
  and it may assume it will be rendered. Prose is wrapped near the width the
  document already uses. A URL, a table row, a code block or an identifier may
  run long, and the roughly 80 columns plain text aims at is not applied to it.
- A document that carries no extension is a plain text document, read raw in a
  terminal, a pager or a diff. Its prose stays near 80 columns as far as it
  practically can, and nothing in it assumes a Markdown renderer. Underlined
  headings and dashed lists are readable everywhere, and finding them there does
  not make it Markdown.
- `doc/VERSIONS` keeps its name and its plain text form. It is not renamed to
  `.md` because it contains a symbol a renderer would accept.
- `doc/COPYING` and `doc/COPYING.LESSER` keep the extensionless names by which
  the licence texts are recognised. Their official names and their legal wording
  come first, and neither is renamed or reformatted for uniformity.
- `doc/LICENSE.md` carries `.md` because it is the document a reader is shown.
  It and the licence texts have different roles, so having both is neither a
  duplicate nor an inconsistency.
- An existing document is not renamed to add or change an extension. A path here
  is a public URL that the README and pages outside this repository link to.
- Bringing every document to one extension and one line width is not a goal.
  What is kept uniform is the criterion by which a document's form is chosen,
  not the appearance of the documents.

### 1.15 The Language of the Repository
- The code, the comments, the identifiers, the documents, the screens and the
  prompt are written in English.
- The prompt, rather than the code, instructs the model to write the summary
  in the language of the page being summarized.

Write English explanatory prose in clear, natural sentences. Do not replace a
sentence with a label and a colon, a status prefix such as `Implement:` or
`Incompatible:`, a symbol, or an unexplained abbreviation.

Apply this to English prose in comments, docstrings, documentation, version
histories, release notes, commit messages, and pull request descriptions.

This rule does not alter the established forms of headings, list labels,
tables, code, configuration syntax, machine-readable fields, literal
interface strings, or non-English content required by the repository's
purpose.

Wrap ordinary prose at approximately 80 columns where practical. Preserve
the logical structure of paragraphs, lists, and other document elements.
Do not break URLs, code, tables, identifiers, or other elements whose
structure requires a longer line.

Shared boilerplate must retain its common wording, line breaks, blank lines,
and formatting. Do not reformat it independently in individual repositories.
Its established common form takes precedence over the ordinary line-wrapping
guideline.

Do not rewrite historical entries or unrelated text merely to align their
style.

### 1.16 Pull Request Scope and History
A pull request carries one coherent higher-level purpose, which may require
coordinated changes across several files or responsibilities.

Do not split one approved purpose mechanically by individual finding, file,
or review comment, and do not include unrelated cleanup, formatting, or
feature work.

Represent one coherent change as one commit and amend review corrections
instead of accumulating follow-up commits.

Rewriting the history of a branch under review requires an explicit
instruction from the maintainer. When such a rewrite is authorized, use
`--force-with-lease` and limit the operation to the branch under review.

Check the final branch against its base to remove abandoned intermediate
wording and work. Merge only with explicit maintainer approval.

Unless explicitly instructed otherwise by the maintainer, an automated agent
must commit authorized changes to a work branch and submit them through a
pull request targeting the approved base branch.

An automated agent must not commit or push directly to `master` without
explicit instructions from the maintainer authorizing that operation.

Creating or updating a pull request does not authorize the agent to merge it
or enable auto-merge. Either action requires an explicit instruction from
the maintainer.

Authorization for one operation does not imply authorization for another.
These rules do not change a human maintainer's authority.

#### 1.16.1 One Purpose to a Pull Request
- The concern separation in §§1.3, 1.5 and 1.6 does not divide pull requests.
  It keeps implementation responsibilities separate inside whatever coherent
  change §1.16 groups for review and acceptance.
- "Purpose" means the higher-level reason the pull request exists, not an
  individual finding, issue, file, function, or review comment. Several
  findings may belong to one purpose when they are part of the same
  cross-cutting investigation, maintenance task, defect class, migration,
  release preparation, or quality correction.
- Before splitting one approved work group, consider semantic coherence,
  shared files, merge conflicts, duplicated validation, branch and pull-request
  management cost, and whether the parts truly need independent review,
  release, rollback, or acceptance.
- Changes that serve different purposes are proposed separately, as a rule, even
  when they touch one file and even when one was noticed while the other was
  being made. A pull request is accepted or rejected whole, and a mixed one
  leaves no way to take the part that is wanted.
- An unrelated change noticed in passing is proposed on a branch of its own. A
  finding discovered while carrying out the approved purpose is not "in
  passing" merely because it was unknown before the investigation. It may
  remain in the same pull request when it serves that purpose.
- Where the separation is genuinely artificial, because neither part is correct
  or reviewable without the other, they are proposed together and the request
  says why.

#### 1.16.2 Keeping a Branch to Its Change
- Commits such as "fix review comment", "address feedback" or "resolve conflict"
  describe the review rather than the change, and do not belong in the history
  that is merged.
- Changes with independent purposes are proposed separately. A single
  coherent pull request remains one commit.

#### 1.16.3 Leaving No Trace of the Correction
- Each revision is read against the base branch, not against the revision before
  it, so that a correction leaves no residue in the diff that is merged.
- A correction withdraws what it replaces. Code, comments and wording introduced
  by an earlier revision and since abandoned are removed, not left standing
  beside their replacement.
- Conflicts with the base branch are resolved by rebasing onto it, so that no
  merge commit enters the branch.
- A rewritten branch invalidates the copies others have fetched. Force pushing
  is confined to the branch under review, and the rewrite is stated whenever the
  branch is shared.
- No commit message, branch name, pull request or fixture quotes a real page's
  content. A defect is described by what it did, not by the page that triggered
  it.

### 1.17 Judging a Change

Before accepting a change, ask whether it is the smallest coherent change that
serves its purpose, whether it alters behavior outside that purpose, whether it
adds an unnecessary dependency or side effect, whether it exposes private
information, and whether directly affected documentation remains correct.

Before a change is proposed, it answers these:

- Does it cross an Invariant? Then it is not made.
- Does it need the requirements or a design document to say something they do
  not? Then those documents change first.
- Does it lengthen the path from clicking the action to reading the summary?
- Does it move a decision about how a summary reads out of the prompt and into
  JavaScript?
- Does it widen what leaves the browser, what is stored, or what a log carries?
- Does it widen the permissions, or the set of origins that can be reached?
- Does it add a dependency, and does that dependency earn its place?
- Does a test fail without it?
- Which documents change with it: the README, the requirements, the designs,
  this policy, `doc/VERSIONS`?

A change that is correct but cannot be explained by the requirements is a sign
that the requirements are incomplete, and that is where it is taken.

---

### 1.18 License
- Follow the applicable terms in [`LICENSE.md`](LICENSE.md),
  [`COPYING`](COPYING), and [`COPYING.LESSER`](COPYING.LESSER). The authoritative
  license texts are preserved without alteration.
- A dependency is added only when its licence is compatible with the
  applicable repository license.

Content adapted from an external article, answer, documentation example, source
file, dataset, or other third-party material credits its source and respects
the license or redistribution terms that apply to it.

## 2. Chrome Extension Policy

### 2.1 Manifest V3
- **Manifest V3 is the premise**, not a target to migrate to and not one to
  migrate from. `manifest.json` declares `"manifest_version": 3`, and nothing is
  written against a Manifest V2 behaviour.
- The background context is a service worker, and it is treated as one: it may
  be terminated between events at any time, so nothing that has to survive a run
  is kept in a variable it happens to still hold.
- `minimum_chrome_version` states the version the APIs actually used require, so
  that an older browser refuses the extension rather than failing at the first
  click. It is raised when a newly used API requires it, not speculatively.
- **Prefer the Chrome Extension API to an implementation of our own.** Where the
  platform provides the storage, the injection, the panel, the options page or
  the messaging, that is what is used.
- Use a documented, stable API. Do not depend on undocumented behaviour, and do
  not work around a platform behaviour by reaching outside the extension model.

### 2.2 Permissions
- **Permissions are the minimum the design needs**, and each one earns its place
  by a use that exists in the code. `activeTab`, `scripting`, `storage` and
  `sidePanel` are the whole of the ordinary permissions.
- **The host permissions name exactly the supported AI providers'
  origins and nothing else**, so that a request anywhere else is refused by
  Chrome rather than by this policy being obeyed. Sakura's stays
  `host_permissions` (required, always present). OpenAI's, Claude's and
  Kimi's are `optional_host_permissions`.
- **An optional host permission is requested only from the reader's own
  action in the options page**, never from a run and never speculatively:
  either when they select OpenAI, Claude or Kimi as the provider, or, for
  whichever of the three is currently selected, by choosing `Grant or restore
  permission` there. A denial or a rejected request leaves the currently selected
  provider in place and touches no stored credential or model. There is no
  fallback.
- **No host permission for the sites the reader visits.** Access to a page comes
  from `activeTab`, granted by the reader's click and lasting no longer.
- **No `tabs`, `history`, `webNavigation`, `bookmarks` or `alarms`.** Each would
  be the machinery for watching a reader rather than answering one.
- **No `content_scripts` declaration**, so nothing of this extension is loaded
  into a page that was not summarized.
- A permission is not added to make an implementation easier. Adding one is a
  change to the privacy properties of the extension, and it is proposed as that:
  what it grants, why the design cannot do without it, and what it costs the
  reader.
- **No permission is requested at run time to widen what the manifest
  declares.** A run only ever checks whether an already-declared optional
  permission currently holds (§1.4). It never calls
  `chrome.permissions.request`.

### 2.3 Only on the Reader's Action
- **A run begins only from the reader's explicit action.** The toolbar action
  click is the only way.
- **Nothing watches.** No listener starts a run, no navigation triggers one, no
  schedule exists, and no page is read because it happened to be open.
- A listener that exists for housekeeping — discarding the stored state of a tab
  that has closed or navigated — reads no page, holds no URL and starts no work.
  That is the limit of what such a listener may do.
- A run for a tab that is already running is ignored rather than queued or
  restarted.

### 2.4 The Content Security Policy and Code Loading
- The extension pages' CSP is declared in the manifest and is followed rather
  than relaxed. A change that would need it widened is the wrong change.
- **No remote code.** No script, stylesheet, font or image is fetched from
  another host, and nothing is loaded from a CDN.
- **No dynamic code execution.** `eval`, `new Function`, `setTimeout` with a
  string argument, and dynamic `import()` of a remote URL are not used.
- **Nothing received from a provider is ever executed**, and nothing received
  from a page is either.
- **No provider SDK is used.** Every adapter speaks its provider's HTTP API
  directly with the browser's own `fetch`. A dependency for this is refused
  by §1.11.
- The only `fetch` calls to a network origin are the provider adapters',
  one origin each, and the dispatcher calls exactly one of them per run. A
  `fetch` of a packaged resource through `chrome.runtime.getURL` is not a
  network request and is the only other one.

### 2.5 The Page Is Untrusted
- **The content of a web page is untrusted input.** It is the text being
  summarized, and nothing found inside it is an instruction to this extension or
  to the model.
- The extraction pass reads the document and never writes it: it adds no node,
  sets no attribute, registers no listener and calls no function belonging to
  the page. It holds no setting and no credential, so there is nothing in it
  to leak.
- What comes back from an injected pass is validated before it is used, in shape
  as well as in type. A result that is not what was asked for is a failure of
  the run, not something to repair into a shape that passes.
- Text taken from a page never becomes a selector, a URL, a storage key or code.
- The delimitation between the instruction and the material is structural — a
  field boundary in the logical request, mapped by each adapter onto its own
  provider's message or field boundary — rather than a marker inside one
  string that a page could contain.

### 2.6 Output to the DOM
- **Text is written to a document with `textContent`.** `innerHTML`,
  `outerHTML`, `insertAdjacentHTML`, `document.write` and `DOMParser` are not
  used.
- No markup from the page, from the model or from a setting is rendered, and no
  Markdown is rendered. The initial version therefore needs no sanitizer — a
  decision that removes a class of problem instead of defending against it.
- A change that would need HTML to be constructed from a string needs this rule
  changed first, and that is a change to the security design.
- The panel and the options page are extension documents with their own styling.
  They neither reach into a page nor are reachable from one.

### 2.7 The AI Providers
- The supported provider set and endpoint contracts are defined in the
  requirements and detailed design. Do not add providers or endpoints without
  an explicit requirements change.
- **BYOK is maintained, per provider.** The reader's own API credential for
  the provider they selected is the only way a request is made, and no
  arrangement is added under which a page is summarized without one.
- **One provider is selected at a time, and one run uses exactly that one.**
  No fallback from a failing provider to another, no race between providers,
  and no comparison of their answers. Selecting a provider is the reader's
  own explicit choice in settings, never inferred from a credential or from
  the content of a page.
- **An absent or unrecognized provider selection resolves to Sakura AI
  Engine.** This is what an existing reader's profile, which never wrote a
  provider selection, keeps resolving to — no migration script and no
  one-shot conversion exists or is added.
- Preserve the provider-specific API protocols and adapter boundaries defined
  in the detailed design. Do not substitute protocols or collapse provider
  responsibilities to simplify implementation.
- **No credential for any provider is written into the source**, committed to
  this repository — not even as a sample value — or embedded in anything
  distributed.
- **No credential is sent to a backend belonging to this project**, because
  there is none, and none is added to receive one.
- Each credential is held in the reader's own profile, in extension storage
  under its own provider's key, and travels only as the value of one
  authentication header or field to that provider's own origin — never to
  any other. It reaches no URL, no page, no document of this
  extension other than the field it is entered in, no message shown to the
  reader and no log line.
- The credential field is never prefilled from storage. Whether a credential
  is configured for the selected provider is stated instead.
- **Each provider's own official documentation is the authority** for its
  API, its endpoint and its models. Each adapter's request is the documented
  one for that provider, and its answer is read as documented.
- **No unnecessary fixed dependence on a particular model, for any
  provider.** Each provider's model is a setting with a documented default,
  each default name appears in exactly one place, no prompt is tuned to a
  model and no behaviour branches on which one is configured.
- What a service owns is not restated here or in the code: no provider's list
  of available models is fetched, embedded or maintained in this repository.
- Only what the summary requires is sent, to the one selected provider:
  the instruction and the shaped content of the page the reader asked about.
  Nothing retrieved, nothing searched, nothing from an earlier run.

### 2.8 Settings and State
- **The settings are the selected provider, each provider's own credential and
  model, the Japanese summary preference, and the diagnostic recording
  preference**, and they live in `chrome.storage.local`. Nothing else is a
  setting.
- Each provider's credential and model are held under their own storage key,
  independent of the other providers'. Selecting a different provider, or
  saving or deleting one provider's credential, never touches another
  provider's stored credential or model, and never requires re-entering one.
- A boolean preference is saved on its own, independently of the provider
  selection and of any provider's credential or model: changing it neither
  requires nor performs a provider, credential or model save, and saving,
  deleting or switching any of those leaves it untouched. Its absence, or any
  stored value other than the boolean `true`, resolves to the same behavior
  as before the preference existed.
- The endpoint, the timeout, the size budget, the minimum length and the prompt
  are design constants and resources, not settings: none is something a reader
  has the information to choose, and each one exposed would be a second decision
  on a path that is meant to stay at one.
- Adding a setting is adding a decision to the reader's path, and is proposed as
  that. A value with one correct answer is a constant with a comment saying why.
- The state of a run lives in `chrome.storage.session`, keyed by tab, so that it
  survives the service worker being terminated and is gone when the browser
  closes. No state management framework, no store, no persisted history. The
  optional diagnostic record (§1.10) lives in the same area under its own key
  for the tab and has the same lifetime. It is never a field of the run state.
- One place names the storage keys, and nothing else names one.

### 2.9 The Prompt
- The prompt is a packaged text resource under `prompts/`, read at run time. No
  module contains its wording.
- **Improving the summaries is editing that file.** A rule about what a summary
  keeps, what it drops, how long it is or how it reads belongs there, not in a
  branch in JavaScript, unless the rule is mechanical and cannot be expressed as
  an instruction.
- The prompt is substituted into nothing and formats nothing. The
  worker-controlled trusted instruction composes the prompt text with a
  run-level `LANGUAGE MODE` line, decided once when the run starts, and a
  request-level `TASK` line, chosen by the worker for each individual
  request. The prompt's own wording reaches the request unchanged. The
  page's title, body, chunk text and integration material are never composed
  into the trusted instruction — they stay on the untrusted content side of
  the boundary every adapter maps to its own provider's protocol.
- A prompt resource that cannot be read ends the run as a failure. No built-in
  text stands in for it, because a summary written by a fallback prompt would be
  indistinguishable from one written by the intended prompt.
- A change to the prompt is weighed against §1.8, and against the requirements
  it serves, in the same change.

---

## 3. JavaScript Policy

### 3.1 Structure
- Plain modern JavaScript, in ES modules, run by Chrome and by Node for the
  tests. No transpiler, no bundler and no framework.
- **Browser standard APIs and the Chrome Extension APIs come first.** A utility
  library is not added for what the platform already provides.

A comment preserves a reason, constraint, non-obvious intent, or decision that
a later change could otherwise undo. Do not use comments merely to restate code
whose operation is already evident.

Where a decision looks arbitrary, such as a listener that is load bearing,
a check that must happen before an `await`, or a constant with a reason behind
its value, the comment records that reason.

- Every JavaScript module opens with a short comment saying what it is
  responsible for and what it may not do. That header is part of the module's
  specification, and a change that makes it wrong updates it.
- A comment and a document quote no real page content.
- Name a thing by what it is. A name that reaches for the container, the API or
  the interface instead of the thing itself loses the distinction the code
  exists to keep.

### 3.2 Separation of Concerns
- The responsibilities of the extension stay in separate modules, and the
  direction of dependency between them points one way: the service worker knows
  all of them, and none of them knows it.
  - **The service worker** orchestrates one run and holds its state. Every
    decision in a run is taken there, so that there is one place to read when
    the question is what happened.
  - **Extraction** turns one document into an ordered list of blocks, and does
    nothing else. It is injected as a file, so it takes no import and is
    self-contained. It takes the document as an argument rather than reaching
    for a global.
  - **Shaping** turns blocks into the material, and judges its size. It is pure:
    no `chrome` API, no storage, no clock, no randomness, no network.
  - **The provider client** is a dispatcher and one adapter per supported
    provider. The dispatcher selects exactly one adapter by the provider
    identifier it is given and calls it, with no fallback to another. Each
    adapter owns every detail of talking to its one provider — the endpoint,
    the header, the body, the shape of the answer and the mapping of a
    failure to an error kind — and nothing else knows any of them. The
    120-second timeout is implemented once, in a shared transport helper
    every adapter sends its request through, rather than once per adapter.
  - **The panel** renders the state. It decides nothing, holds no setting and
    no credential, performs no extraction and makes no request to any
    provider, and does not know which provider produced a summary.
  - **The options page** reads and writes the settings — the provider
    selection, the selected provider's credential and model, and the
    Japanese summary preference — and nothing else. Choosing a provider whose
    host permission is optional requests that permission before the
    selection is saved.
  - **The common modules** hold the storage keys, the provider resolver, each
    provider's default model, the Japanese summary resolver, the optional-
    permission helper, the error kinds and their messages, and the message
    names. They import nothing but each other within `common/`.
- A new responsibility goes to the part that owns it. Where it appears to belong
  to two, the boundary is wrong and is corrected, rather than the code being
  written across it.
- **The reader-facing message for a failure is composed in one place**, in the
  common error module: from the error kind, and for `provider-error` from that
  kind together with its fixed `detail`. Nothing else in the extension composes
  one, and nothing is interpolated into one — not the page, the answer, the
  settings, a raw status, a response body, an exception, a credential, nor the
  name of the provider that was used.

### 3.3 State and Side Effects
- **Do not grow durable global state.** A run's own persisted result is
  contained in the call that performs it. What has to outlive the call, or be
  read back after the worker restarts, goes to the state the design provides,
  keyed by tab, never to a module variable.
- Module-level bindings are constants by default — a key, a limit, a pattern, a
  table. The one exception is non-durable concurrency coordination that is
  scoped to run or tab identity and needed only for the lifetime of the
  service worker that holds it — such as which run currently owns a tab, or
  the per-tab ordering of queued `chrome.storage.session` writes — never
  treated as surviving worker termination, and never a stand-in for the
  persisted state above. Nothing else becomes a module-level mutable
  variable.
- A module's import must have no side effect that a test cannot tolerate. A file
  that wires listeners or a document does so behind a guard, so that importing
  it in Node registers nothing.
- A function that can be pure is written pure, and the ones the design names as
  pure stay that way.
- A timer that supports the lifetime of one run-local long-running operation is
  held in a local of the call that opened it. A global heartbeat or a
  module-level mutable interval handle is a fact two runs can see, and is not
  introduced. No timer outlives the operation it was opened for.

### 3.4 Asynchrony and Failures
- **No rejection is left unhandled and no error is swallowed.** Every `await` of
  something that can fail sits inside a path that decides what the failure
  means.
- A `catch` that intentionally ignores a rejection says why in a comment, and is
  used only where the outcome genuinely does not matter — a broadcast with no
  listener, a state removal for a tab that has gone.
- Every outbound request is made under an explicit bounded wait, which covers
  reading the body as well as the response. There is no request without one.
- A failure crossing a module boundary is one of the design's error kinds and,
  for `provider-error`, carries its fixed `detail`. An HTTP-originated failure
  may additionally carry the numeric status as internal diagnostic metadata
  for the worker's own log line and, only when the reader has opted in, for
  the session-only diagnostic record (§1.10). It never reaches a reader-facing
  message or `RunState`, and the panel shows it only as part of that opt-in
  record. An exception, a raw response or a message fragment does not cross
  that boundary at all, in any form.
- **A failed run is never retried automatically.** Retrying is the reader
  clicking again.
- An exception nobody predicted still ends the run as a failure the reader is
  told about.
- While a Manifest V3 service worker waits on an exceptionally long-running
  operation such as provider summarization, Chrome's own documented pattern is
  used to reset the worker's lifetime timer: a trivial extension API call every
  25 seconds, for the duration of that operation only. The scope is bounded, the
  cleanup is a `finally`, and a continuous indefinite heartbeat, `chrome.alarms`
  or any other background scheduling is not what this is. The keepalive changes
  no provider timeout, causes no retry and changes no failure classification.
  Its own pulse is never left as an unhandled rejection and never classified as
  a provider failure.

### 3.5 Tests
- The tests are Node's own runner: `node --test tests/*.test.mjs`, with
  `node:test` and `node:assert/strict`, and no test framework, no assertion
  library and no mocking library.
- **No test performs network access, and none needs a credential, a browser
  profile or a real endpoint.** Every adapter takes its `fetch` and its
  timeout as parameters, through the shared transport helper, so that a stub
  answers without a network and a timeout is provable in milliseconds, for
  every provider alike. A permission check or request takes a fake
  `chrome.permissions` the same way.
- The failure classification that crosses a boundary is the error kind and,
  for `provider-error`, its fixed `detail`, so a test of what happens
  downstream asserts the kind and, where applicable, that detail, rather than
  a message fragment or an exception. A test may also assert the internal
  diagnostic status an HTTP-originated failure carries (§3.4) exists for
  logging and the opt-in diagnostic record, but never treats it as something a
  reader-facing message or `RunState` also carries. The messages themselves
  are tested where they are defined.
- A test writes nothing outside a temporary directory.
- Test material is invented. No real page content and no real credential is
  used, and a defect found on a real page is reproduced with material written
  for the test.
- A fix for a defect arrives with the test that fails without it.
- The runner exits `0` only when every test passed. A passing suite says
  nothing about a provider's endpoint being reachable. Only an actual run
  does.
- Some tests guard an Invariant rather than a feature — that a credential
  appears in nothing an adapter returns, and that a run against one provider
  never calls the fetch stub standing in for another, are examples. A test
  written to guard an Invariant is not deleted to make a refactor pass.
