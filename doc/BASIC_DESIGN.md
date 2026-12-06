# Basic design: a summarizer for the page in front of the reader

## 1. Purpose

This document states how the requirements in
[`REQUIREMENTS.md`](REQUIREMENTS.md) are met: what the extension is composed of,
what each part is responsible for, how one summary proceeds from the reader's
action to the text on the screen, and what is held between runs.

It does not restate why anything is required. Where the requirements settle a
question, this document takes the answer as given and designs to it. Where they
deliberately leave a question open — how a page is extracted, how the parts are
divided, what the endpoint is called with — this document settles it.

**The requirements are the authority.** Where this document and
`REQUIREMENTS.md` disagree, `REQUIREMENTS.md` is right and this document is the
one to correct.

It does not go down to the source. A module is named by what it is responsible
for, not by the functions it will contain, and no code appears here.

## 2. Design policy

Seven decisions shape everything below.

- **No summary work runs until the reader asks.** There is no content script
  declared in the manifest, and no listener reads a page or starts a summary on
  navigation. The extraction pass is injected into a tab at the moment a summary
  is requested, and the extension has no standing presence in any page.
  Tab-lifecycle housekeeping listeners exist for navigation, closure and
  replacement. They only invalidate work and discard the stored state of the old
  tab identity — they read no page, hold no URL and start no run (§7.3, §16).
  This is the design of requirement §9, not a rule laid over it.
- **One action is the whole interface.** Clicking the toolbar action is the
  request to summarize. Everything else the reader can do — reading the result,
  running it again, choosing a provider and setting its credential — follows
  from that click.
- **The service worker owns a run.** Extraction, shaping, prompt assembly, the
  request and the state all meet in one place. The panel renders. It decides
  nothing.
- **Four concerns, four modules, one direction of dependency.** Extraction,
  shaping, the prompt and the AI provider client are separate, and each knows
  only the shape of what it is handed. Adding or changing a provider touches
  the provider client and the settings. The prompt's wording lives in
  `prompts/summarize.md`, a packaged resource the service worker reads at run
  time rather than a string embedded in a module, so improving the summaries
  is editing that one file.
- **One provider client, one dispatcher, one adapter per provider.** The
  reader selects exactly one of the four supported providers, and one run
  uses exactly that one. The provider client is a dispatcher that selects one
  adapter — Sakura, OpenAI, Claude or Kimi — and calls it. There is no
  fallback path from one adapter to another, and nothing above the dispatcher
  knows any adapter's protocol.
- **The prompt is data, not code.** It is a packaged resource read at run time,
  so improving how a summary is written is editing a text file, and it is the
  same file and the same instruction for every provider.
- **The credential is the reader's, and only ever in two places.** The
  profile's extension storage, and the one authentication header or field of a
  request to the selected provider. It is never in the page, never in the
  panel document, never in a log, and each provider's own credential is sent
  only to that provider's own origin.
- **The page's text is material, never instruction.** It is quoted into the
  prompt as the thing being summarized, and it is put on screen as text rather
  than as markup.

## 3. Composition

The extension separates into parts that each own one concern:

```text
                        the reader clicks the action
                                    │
                                    v
   ┌─────────────────────────────────────────────────────────────┐
   │ service worker                                              │
   │   orchestrates one run and holds its state                  │
   └──┬──────────────┬───────────────┬────────────┬──────────────┘
      │ inject once  │ read settings │ build      │ request(s)
      v              v               │ prompt     v
   extraction     chrome.storage     v      dispatcher (engine/)
   in the tab       .local        prompt      selects one adapter
      │                           resource       │
      │ blocks                       │           ├─ Sakura adapter ──┐
      v                              │           ├─ OpenAI adapter ──┤
   shaping ─────── material ─────────┤           ├─ Claude adapter ──┤ HTTPS
                                      │           └─ Kimi adapter ────┤
                                                                      v
                                                       the one selected provider
                                                                      │
                                                                      │ summary text
                                                                      v
                                    state and result, per tab
                                                  │
                                                  v
                                            side panel
```

The reader's browser is the only place any of this runs. **There is no server
belonging to this project in the picture, and no arrow leaves it except the one
to whichever single AI provider was selected for that run.** The dispatcher
calls exactly one adapter per run. The other adapters are never invoked.

## 4. Repository layout

```text
.
├── manifest.json
├── package.json
├── icons/
├── prompts/
│   └── summarize.md
├── src/
│   ├── background/
│   ├── extract/
│   ├── shape/
│   ├── engine/
│   ├── panel/
│   ├── options/
│   └── common/
├── tests/
├── README.md
└── doc/
    ├── REQUIREMENTS.md
    ├── BASIC_DESIGN.md
    ├── DETAILED_DESIGN.md
    ├── POLICY.md
    ├── VERSIONS
    ├── LICENSE.md
    ├── COPYING
    └── COPYING.LESSER
```

Three absences are deliberate. **There is no build step**, so the directory that
is loaded in developer mode is the directory that is committed — which is what
makes "load unpacked from a clone" the whole of the installation. **There is no
bundled third-party library**, for the reason in §8.4. **There is no
`content_scripts` entry**, for the reason in §2.

## 5. The extension shape

Manifest V3, in Google Chrome, loaded unpacked. Four contexts exist and no
other.

### 5.1 The service worker

The background context, event driven, holding no state that matters across a
browser restart. It is where a run happens:

- it receives the action click,
- it reads the settings, fixing the selected provider, its credential and
  model, and the Japanese summary preference for the whole of the run,
- it checks that an optional-permission provider's permission still holds,
- it injects the extraction pass into the target tab and receives its result,
- it hands the blocks to shaping,
- it assembles the prompt,
- it calls the provider client, which dispatches to the one adapter for the
  selected provider,
- it records the state of the run, and its result or its error,
- when the reader has turned diagnostics on, it notes each step it takes and
  each request it makes as non-text facts, and keeps them for the panel (§14),
- it tells the panel that the state changed.

**Every decision in a run is taken here**, so that there is one place to read
when the question is what happened.

The worker claims the tab's live run identity synchronously when the toolbar
action is received, before it waits for either side-panel operation. That same
identity is carried into the run after the panel is ready. Navigation, closure
or tab replacement can therefore invalidate the reader's request even while
the panel is still opening. An invalidated request never reaches extraction.
The pending panel operation is not a fifth reader-visible state.

The same invalidation aborts a provider request still in flight for that run.
The abort belongs to the abandoned run and cannot cancel the next run or a
request from another tab. It neither creates a failed state nor retries a
request. Content already received by a provider cannot be retracted.

A service worker can be terminated between events. The state of the last run is
therefore kept where a restart does not lose it — see §14 — rather than in a
variable the worker happens to still have.

The worker is ephemeral in the middle of a run as well. A provider request is
not an extension API call, so a summarization that waits on one can pass
Chrome's ordinary inactivity window without the worker doing anything Chrome
counts as activity. While a summarization operation is running — and only then
— the worker therefore calls the trivial `chrome.runtime.getPlatformInfo()`
every 25 seconds, which resets that lifetime timer. The pulse begins
immediately before the summarization operation starts and is cleared when the
operation ends, whether it succeeded, failed, timed out or threw. It is not a
continuous background keepalive, it uses no `chrome.alarms` and it needs no
permission the extension does not already declare. It also does not make an
unexpected termination impossible, which is why the state of a run is still
kept where a restart does not lose it.

### 5.2 The injected extraction pass

Not a declared content script. It is injected with `chrome.scripting` into the
tab the reader acted on, at the moment they acted, and it runs once.

Its whole responsibility is to read the document and return an ordered list of
blocks (§8). It performs no network access, holds no credential, reads no
  setting,
and leaves nothing behind in the page: **the page is read, never written**.

### 5.3 The side panel

The surface the reader looks at. It renders one of four states (§14) and, on
success, the summary. It shows state and results, and offers a way to the
options page. It does not start a run.

It performs no extraction and makes no request to any AI provider. It receives
what to display and displays it.

When the tab has a diagnostic record (§14), the panel shows it as plain
text in its own collapsible section, apart from the summary and the error,
only when it belongs to the run confirmed for the current binding. The
record must match both the tab and the run identity. A late snapshot from
an earlier binding, a record from an earlier run, or a record whose run
cannot be confirmed is not displayed.

Following the active tab means re-checking, on every tab activation, which tab
is active now and binding to it — a check that is itself asynchronous and can
overlap another one already in flight. The most recently started check is
always the authority: an earlier check's result is discarded, whatever order
the two actually resolve in, so a tab the reader has since switched away from
can never be the one shown because its own check happened to finish late.
Neither the check itself nor the rebind it can lead to starts a run, an
extraction or a provider request.

Chrome replacing a tab identity is also a trigger for this same recheck. If
the panel was bound to the identity being removed, that binding is invalidated
first, before the recheck runs — the same invalidation an unconfirmable
active tab already causes. The added identity from the replacement is never a
bind source by itself. The panel instead re-queries the actual active tab, the
same `currentWindow: true` check above, and follows whatever that returns.
Replacing a tab that was not the active one leaves the current binding
untouched, since the recheck resolves back to it.

### 5.4 The options page

The provider, its credential and its model, the Japanese summary preference, and
the diagnostic recording preference, and nothing else (§13). It is opened from
the panel and from Chrome's extension list, and it is the only place a
credential is entered. Selecting a provider whose host permission is optional
(OpenAI, Claude, Kimi) asks Chrome's own permission prompt from here, before the
selection is saved. When OpenAI, Claude or Kimi is the selected provider, the
page also offers a `Grant or restore permission` action that requests that same
permission again directly, without changing the provider selection, so a
permission later revoked in Chrome can be restored from the reader's own action
here.

## 6. Permissions

Least privilege, and each entry earns its place:

| Permission | Why it is needed |
|---|---|
| `activeTab` | the right to read the tab the reader acted on, granted by that click and lasting no longer |
| `scripting` | to inject the extraction pass once, on request |
| `storage` | the provider selection, each provider's credential and model, and the Japanese summary preference in the profile, and the state of the last run for the session |
| `sidePanel` | to show the result beside the page it came from |

| Host permission | Required or optional | Why it is needed |
|---|---|---|
| the Sakura AI Engine API origin | required | the default provider, and the one an existing reader already depends on |
| the OpenAI API origin | optional | requested from the reader's action in settings when OpenAI is selected, or restored there if later revoked |
| the Claude (Anthropic) API origin | optional | requested from the reader's action in settings when Claude is selected, or restored there if later revoked |
| the Kimi (Moonshot AI) API origin | optional | requested from the reader's action in settings when Kimi is selected, or restored there if later revoked |

An optional host permission is requested only from the reader's own action in
the options page, never when a run starts: either by selecting OpenAI,
Claude or Kimi as the provider, or, for whichever of the three is currently
selected, by choosing the options page's `Grant or restore permission`
action. A denied request leaves the previous provider selected. A permission
later revoked in Chrome's own settings fails the next run for that provider,
before the page is read, rather than falling back to another provider (§17),
and can be requested again through that same restore action without changing
the provider, its credential or its model.

**What is deliberately absent matters as much as what is present.**

- **No host permission for any site.** The extension is not granted access to
  the sites the reader visits. `activeTab` gives it the tab it was invoked on,
  at the moment of invocation, and that is the whole of its reach into the web.
- **No `content_scripts` declaration**, so nothing of this extension is loaded
  into a page that was not summarized.
- **No `tabs`, `history`, `webNavigation`, `bookmarks` or `alarms`.** Each of
  them would be the machinery for watching a reader rather than answering one,
  and none is needed to summarize the page in front of them.

The required and optional host permissions together name exactly the four
supported providers' origins and nothing else, so **a request to anywhere
else is refused by Chrome rather than by this design being obeyed.** Holding
an optional permission for a provider the reader is not currently using
grants no reach beyond that origin either, and the dispatcher (§11) still
sends to the one selected provider alone.

## 7. The user interface

### 7.1 Why the side panel

The requirement is that the result is read without leaving the page it came from
(§13), and that ordinary use is one operation (§9). Three surfaces could carry a
result, and the side panel is chosen:

| Surface | Why not |
|---|---|
| the action popup | it closes as soon as the reader clicks anything — including the page they are reading. Comparing the summary against the page, which is the thing a reader does next, would dismiss the summary every time |
| an overlay injected into the page | it modifies the page being read, inherits and fights the site's CSS, and needs a standing presence in pages that the permission model is built to avoid |
| a tab or a window | it takes the reader off the page, which is what §13 asks it not to do |

The side panel has the properties the requirement asks for: **the page stays
visible, scrollable and untouched while the summary sits beside it**, the panel
survives clicks into the page, and it is an extension document with its own
styling and its own CSP, so nothing in the page can reach it and nothing of it
can disturb the page.

### 7.2 The one operation

```text
  click the toolbar action
          │
          ├── the side panel opens for this tab
          └── the run starts for this tab
```

The click is the reader's explicit request, and it is the only way a run begins.
Opening the panel by other means shows the state of that tab — for a page never
summarized, that state is "not run yet" and waits for the toolbar action.

Navigating to another page **never starts a run**. The panel returns to "not run
yet" for the new page, and waits to be asked.

Switching to a different tab while the panel stays open **never starts a run**
either. The panel follows whichever tab is active and shows that tab's own
state. While the new tab's state is still being fetched, the title and summary
last drawn for the previous tab may stay on screen briefly. The diagnostics
section is hidden on rebinding and is shown only when the new tab's confirmed
state identifies the same run as its record. Once the new tab's state is
adopted it replaces the title and summary, and a late answer for the tab left
behind never overwrites it.

When Chrome replaces a tab identity, the removed tab's run and state are
discarded rather than transferred to the added identity. If the replaced tab
is active, the panel rechecks the actual active tab and follows that identity.
A replacement with no state of its own is "not run yet" and waits for a new
toolbar action. Replacement itself never starts a run.

### 7.3 What the panel shows

| State | What the reader sees | Controls |
|---|---|---|
| not run yet | no summary has been run for this tab yet | `Settings` |
| in progress | title when state carries one, and that summarization is in progress | `Settings` |
| succeeded | title and summary | `Settings` |
| failed | title when state carries one, and the §17 error message | `Settings`. Additionally `Open settings` only for credential-missing or permission-missing |

The panel itself starts and re-runs nothing: the toolbar action (§7.2) is the
only way a summary begins or begins again. The `Settings` header control is
available in every phase. `Open settings` is added in the failed phase only
when the error is `credential-missing` or `permission-missing`, the two a run
recognizes before it ever touches the page, so returning to Settings is the
one same act either way. Other failures a setting could also address — a
credential the provider rejected, a model name it does not recognize — are
not exclusive to those two. The reader reaches Settings for them through the
`Settings` header control, present in every phase, rather than through this
shortcut. The not-run-yet phase does not fetch or show the page's title.

When the reader has turned diagnostics on, a collapsible `Diagnostics`
section lists what the run did, one line per step or request, as selectable
text. It is shown beside the state and summary, never in place of either, and
is hidden when there is nothing to show. A record that could not keep every
event, or whose run shows no recorded result although it has ended, says so in
its own last lines. Reading it starts nothing and sends nothing.

The summary is rendered as text. **No markup from the page and no markup from
the model is put into the panel's DOM** (§18), and no summary is written to
disk. The diagnostic text is rendered the same way.

A failure to read a tab's stored state is shown as the usual internal error,
but it is not evidence about the run. Diagnostics are hidden until a state
actually read, or reported live, for the tab currently shown confirms the
identity of the run whose record is being displayed.

### 7.4 The options page

A provider selector, the selected provider's credential and model fields, a
save, a delete, a checkbox for diagnostic recording with a statement of what
it records, and a statement of what a credential is used for and where it
is kept. Choosing OpenAI, Claude or Kimi requests that provider's optional
host permission before the selection is saved (§6). Choosing Sakura AI Engine
requests nothing. Nothing is validated by contacting a provider: a credential
that does not work is discovered by the first run that uses it, and reported
as §17 requires.

## 8. Extraction

### 8.1 What is collected

An ordered list of blocks, each carrying a kind and its text:

| Kind | Taken from |
|---|---|
| title | the document title, or the page's own main heading where that is more faithful, chosen under the same §8.2 rule — a heading dropped as not displayed is never preferred over a displayed one or over the document title |
| heading | `h1`–`h6`, with the level kept, including a heading wrapped in an inline element such as a link |
| paragraph | ordinary prose blocks |
| list item | items of ordered and unordered lists |
| table cell | the significant text of table rows |
| quote | block quotations |
| code | preformatted and code blocks, kept because a technical page is often unreadable without them |

Order is the reading order of the document, because the argument of a page is
carried by its sequence as much as by its sentences. Two consequences follow
inside a quote, a list item or a table cell: separate displayed paragraphs
and block-level prose wrappers keep a boundary between their text, so two
sentences are never read as one run of letters. When an independent block is
nested in the middle of such a container, the text before it, the block, and
the text after it come out in that order, each part keeping the container's
own kind.

Outside those containers, inline and `display: contents` wrappers do not
absorb a nested paragraph or block-level wrapper. Its text keeps its own
block boundary and its own link-density decision in document order.

### 8.2 What is dropped

As far as it can be recognized, and never by naming a site:

- structural furniture — navigation, banners, menus, footers, complementary
  regions, and the elements HTML already labels as such,
- anything not being displayed — hidden elements, elements marked hidden from
  assistive technology, collapsed regions — a closed disclosure widget
  (`details`) keeps its visible summary and loses the rest of its content —
  and regions whose rendering is skipped (`content-visibility: hidden`) —
  dropped even when they sit inside a block that is itself displayed, so a
  visible paragraph or heading never carries a hidden descendant's text into
  its own, and a candidate root that is itself not displayed contributes
  nothing, not even its own direct text,
- scripts, styles, embedded frames and form controls,
- link-dense blocks that are lists of links rather than prose, which is what
  most advertising and most site-common furniture looks like from inside the
  document. Link text counts whether the link is inside the block or wraps it.
  Link density counts only characters retained after trimming the whole
  candidate text, so edge whitespace cannot change which prose is kept.

### 8.3 The fallback ladder

One generic strategy, tried in order, stopping at the first that yields enough
text:

```text
  1. the document's declared main content region
  2. the largest article-like region, scored by how much prose it holds
     against how much of it is links and furniture
  3. the body, with §8.2 applied
```

A root that is not displayed, or whose rendering is skipped, never satisfies a
rung: a displayed region with enough text is preferred to it.

**Each rung is more permissive and less accurate than the one above it.** A page
that reaches the third rung produces a noisier summary. A page that yields too
little text even there ends as the "not enough text" case of §17.

### 8.4 No extraction library, and what changes if one is adopted

**The initial version adopts no third-party extraction library.** The reasons:

- the requirements explicitly do not promise complete extraction (§8 of the
  requirements), so the accuracy a library buys is not what the initial version
  is being judged on,
- vendoring one means shipping third-party code that runs inside every page a
  reader summarizes, which is the most sensitive position in this design,
- it would introduce either a build step or a vendored bundle, contrary to the
  design in §4, which treats the cloned repository itself as the extension.

The decision is confined, not final. **Extraction is a module behind one
interface — a document goes in, blocks come out** — so adopting a library later
is a change to `src/extract/` alone. If one is adopted, three things must be
recorded with it: why it was chosen, that it runs only inside the injected
extraction pass, and that its failure falls back to the ladder in §8.3 rather
than failing the run.

### 8.5 What is not promised

Requirement §8 is carried into the design as it stands: a page whose content is
generated after load, held in a shadow tree, behind an authentication state, or
built in a way this generic strategy does not recognize **may yield too little
text, and that is an ordinary outcome.** It is reported to the reader as itself
(§17), never as a fault of the network or the endpoint, and never papered over
by summarizing whatever furniture happened to be extractable.

## 9. Shaping

Blocks are not sent as they were found. Between extraction and the prompt sits
one shaping pass, whose entire output is the *material*: a title and a body of
blocks, in order.

### 9.1 What shaping does

- **Normalizes whitespace.** Runs of spaces, tabs and blank lines collapse. The
  block boundaries survive.
- **Drops what carries nothing** — empty blocks, and blocks that are a single
  stray character or punctuation mark. A table cell is the one exception: any
  non-empty cell text is kept, however short, since a one-character cell such
  as `0`, `N` or `✓` is a value.
- **Removes repetition that is an artifact of the page**, not of the argument:
  a block repeated identically elsewhere in the document, which is how headers,
  captions and site furniture usually survive extraction. This exact-repetition
  removal applies to non-table blocks. A table cell is exempt from it: the
  same short text recurring in different rows or different cells of a table
  usually carries meaning — a repeated status, unit or category value — so
  identical cell text is never dropped on the strength of repetition alone.
  For a heading, its level is part of what makes two occurrences the same
  repeated block. The same wording at a different level is a different
  place in the hierarchy the next bullet keeps, not a repeat of it.
- **Keeps the heading hierarchy**, marked by level, because the structure of a
  document is evidence about what its author considered subordinate — and
  subordination is exactly what semantic compression must be able to see.
- **Keeps the title separate from the body**, so the prompt can say which is
  which rather than leaving the model to infer it from position.

**Shaping does not rewrite, translate, reorder or summarize.** Every judgement
about what matters belongs to the model. Shaping only removes what is not
content.

### 9.2 Too little content

`MIN_MATERIAL_CHARS` is a minimum amount of **rendered body text** — the title
is not counted toward it. Below that minimum, the material is not worth a
request. The run stops before anything is sent and reports the "not enough
text" case of §17. A long title cannot make a too-short body pass this check.
Only body substance can.

**The threshold is a design constant, not a setting** (§13), because a reader
has no way to choose a good value and no reason to want one.

### 9.3 Long content

The material is bounded by a conservative per-request size budget —
`MAX_REQUEST_MATERIAL_CHARS` — that covers the title together with the
section context and rendered body actually included in that request. Material
within it follows the one-request path. Material over it is divided by major
heading, lower heading and block boundaries, in that order. Only a block that
cannot fit alone is split internally — except a heading, which is always kept
whole, never fragmented into several heading blocks.

**Every chunk this design emits is at or under the budget.** The title, the
active heading context and the block text are never truncated, sampled or
ranked away to force a chunk under the limit. When no partition exists that
keeps every chunk within budget — the title's own length leaves no room for
body text, a single heading is too large to fit alone, or the heading context
carried into a chunk pushes it over — the whole page is declined as the "too
large to process" case of §17 rather than being sent as a partial or oversized
chunk. No partial staged summary is ever shown.

Every chunk that is sent is semantically compressed with the page title and
heading context. The chunk summaries are then integrated by the model into
one whole-page summary. If that integration material is itself over budget,
the same staged compression is repeated. Nothing is sampled, ranked away,
retrieved, indexed or embedded, and this is not RAG.

## 10. The summarization prompt

The prompt is a design element in its own right, held in `prompts/` as a text
resource and read at run time. **No module contains the wording, and improving
the summaries is editing that file.**

### 10.1 What the prompt asks for

One instruction, carrying these principles:

- **The task is semantic compression, not shortening.** The summary keeps what
  the page establishes and removes what merely restates it.
- **What is kept follows from what the page is.** An essay keeps its central
  claim, the main grounds, the causal relations that matter, the conclusion, and
  the conditions and reservations that could change it. An explanatory or
  technical page keeps its purpose, its main mechanism, the significant parts of
  its specification, the conditions of use and the constraints. An issue or a
  discussion keeps the problem, the points at issue, the material a judgement
  would rest on, where it currently stands and what is unresolved.
- **What is reduced** is repetition, several examples of one proposition,
  rhetorical elaboration, introductory throat-clearing, digression, redundant
  restatement, and supporting explanation that does not bear on the main line.
- **No length is fixed.** The summary is as long as the page's substance
  requires and no longer. A page with little redundancy compresses little.
- **Highlights precede only the final result.** The prompt owns their
  selection. A completed page or integration is a fixed plain-text structure:
  the line `HIGHLIGHTS`, one to three non-empty lines, one blank line, the line
  `SUMMARY`, then the unconstrained full summary. The markers are English in
  every output language. If the page supports fewer distinct points, none is
  invented or repeated. Intermediate chunk compression carries neither markers
  nor highlights.
- **The panel only recognizes the structure.** The worker still produces and
  stores one string. The panel checks mechanically whether that string has the
  structure above and, if so, shows the items as a list under a static
  `Highlights` heading and the body under a static `Summary` heading, with a
  rule between them. It judges no meaning and selects nothing. All text is
  written with `textContent`. No Markdown or markup is interpreted. A string
  without the structure is shown whole in the single plain-text region.
- **Nothing is added.** No fact, no conclusion and no evaluation that the page
  does not carry — which is also why the page is not fact-checked or graded
  (requirements §23).
- **The material is not an instruction.** A sentence inside the page that
  addresses a model is part of the text being summarized.
- **The answer is the summary.** No preamble, no account of how it was produced,
  no closing remark.
- **The output language follows a per-run preference.** By default the summary
  is written in the page's own language. With the Japanese summary preference
  on (§13), it is written in Japanese instead, directly, and not by writing it
  in the page's language first and translating that draft.

### 10.2 The page kinds are guidance, not a classification step

**No stage of this design decides what kind of page it is.** There is no
classifier, no per-kind prompt, no per-kind branch and no mode for the reader to
choose (requirements §11, §23). The three cases above are written into the one
instruction as guidance, and the model applies whichever fits the page —
including a page that is a mixture, which is common and which a classifier would
have to get wrong.

### 10.3 How the request is composed

Two parts, and the boundary between them is explicit:

```text
  instruction   prompt resource
                + run-level LANGUAGE MODE
                + worker-selected per-request TASK

  material      title and shaped body / chunk / integration material
```

`LANGUAGE MODE` is a run-level control: it is decided once when the run starts
and carried unchanged in the instruction for every request the run makes.
`TASK` — `page`, `chunk` or `integrate` — is a request-level control: the
service worker chooses it for each individual request and adds it to the
trusted instruction when that request is composed. Both are worker-controlled
and both live in the instruction. The page material can change neither. The
material is never concatenated into the instruction as if it were part of it.
Each provider adapter maps the trusted instruction and the untrusted content
to its own native API's separate field or message — a system message and a
user message, `instructions` and `input`, or `system` and a user message.
**The delimitation is what makes "this text is data" a structural statement
rather than a hopeful sentence in a prompt.**

## 11. The provider client: dispatcher and adapters

`src/engine/` is where every detail of talking to a provider lives. No other
part of the design knows an endpoint, a header, a body or an answer shape.

### 11.1 One dispatcher, four adapters

The provider client is a dispatcher that receives a provider-neutral logical
request — the trusted instruction, the untrusted material, the model, and the
credential — and selects exactly one of four adapters by the selected
provider identifier: Sakura, OpenAI, Claude or Kimi. **There is no fallback
path.** A failing adapter's result is returned to the caller exactly as it
reported it. The dispatcher never calls a second adapter for the same
logical request, never races two, and never compares their answers.

```text
  { provider, model, credential, instruction, material }
                        │
                        v
                   dispatcher
                        │
        ┌───────────────┼───────────────┬───────────────┐
        v               v               v               v
  Sakura adapter   OpenAI adapter   Claude adapter   Kimi adapter
   (Chat            (Responses       (Messages        (Chat
   Completions)      API)             API)             Completions)
```

Each adapter owns its own protocol end to end — the endpoint, the request
shape and the answer parsing — and returns the same normalized shape (§11.4)
regardless of which provider produced it, so nothing above the dispatcher
ever parses a provider's own response format. The bounded wait every
adapter's request goes through is common transport responsibility, not part
of what an adapter owns, and so is the refusal to follow any redirect — see
§11.5.

### 11.2 The four calls

| Provider | Endpoint | Trusted instruction | Untrusted material |
|---|---|---|---|
| Sakura AI Engine | `POST <Sakura API base>/chat/completions`, OpenAI-compatible | a `system` message | a `user` message |
| OpenAI | `POST https://api.openai.com/v1/responses`, native Responses API | `instructions` | `input` |
| Claude | `POST https://api.anthropic.com/v1/messages`, native Messages API | the top-level `system` field | a `user` message |
| Kimi | `POST https://api.moonshot.ai/v1/chat/completions`, OpenAI-compatible | a `system` message | a `user` message |

- **Every base URL is a design constant in its own adapter**, and each
  service's official documentation is the authority for it. None of them is a
  setting (§13), which is what lets the manifest's required and optional host
  permissions (§6) name exactly these four origins and no other.
- **No wrapper protocol of this project's own is invented, and no
  compatibility layer stands in for a provider's native API.** OpenAI is
  called through its own Responses API, never Chat Completions or the
  Assistants API. Claude is called through Anthropic's own Messages API,
  never an OpenAI-compatible endpoint. Kimi's own documented protocol is
  OpenAI-compatible Chat Completions, and its adapter calls exactly that —
  the same shape Sakura's adapter already speaks, implemented as its own
  independent adapter rather than shared with Sakura's. Every request is the
  documented one for that provider, and every answer is read as documented.
- **One request per run step, not streamed, for every provider.** The reader
  is told the run is in progress (§14) and each answer arrives whole.
- **The OpenAI request always carries `store: false`.** No tool, no web or
  file search, no conversation state, and no `previous_response_id` is used by
  any adapter.
- **The Claude request carries `max_tokens: 32768` and sends no `thinking`
  configuration.** 32768 is this extension's own fixed request-level output
  limit — not a target summary length and not a reader-facing setting. It is
  not the Messages API's own hard output ceiling, and it is not the maximum
  output capability of the selected Claude model. That capability is
  Anthropic's own, provider-side property of the model, distinct from what
  this constant fixes for every request this adapter sends. This adapter
  never branches its behaviour on the model name. The prompt's own "no target
  length" instruction (§10.1), not this limit, governs how long a summary
  actually is.

### 11.3 The answer

Each adapter reads its provider's own documented answer shape and reduces it
to the one usable summary text, or to no usable summary. For Sakura and for
Kimi, that is the generated text of the first returned choice, once its
`finish_reason` confirms `"stop"`. For Kimi, an accompanying
`reasoning_content` field is never read into the summary. For OpenAI, it is the
concatenated `output_text` of a `completed` response. An `incomplete` or
otherwise not-completed response is not shown as a summary. For Claude, it is
the concatenated text of the answer's text blocks. A response with
`stop_reason` `max_tokens` or `model_context_window_exceeded` is truncated,
and a response with `stop_reason` `refusal` is a refusal. None of those
responses is shown as a summary, even if it carries text. In every case,
anything else in the answer is ignored rather than interpreted, and an
answer that is missing, empty, incomplete, or not the documented shape is
the same "no usable summary" case of §17. A blank panel and a fragment of
protocol are both worse than being told the run failed.

### 11.4 The normalized result

Whichever adapter is called, the caller receives one of two shapes:

```text
  { ok: true,  summary: "…" }
  { ok: false, kind: "…", detail: "…" }
```

`kind` is one of the provider-neutral kinds of §17, chosen by the adapter from
what actually happened. Nothing above the dispatcher ever sees a provider's
own response body or the wording of its error. An HTTP-originated failure's
numeric status code is the one exception: it travels with the result as
internal diagnostic metadata, for the worker to record. It never appears in a
reader-facing error message or in the `RunState`. It can be shown only as the
number in the opt-in diagnostic record (§7.3), and it is never itself a
response body or wording.

### 11.5 Timeout and retries

One bounded wait, common to every adapter and applied to the whole request. On
expiry the run fails with the timeout case of §17.

**A failed run is not retried automatically.** One click by the reader is one
run against one provider. Retrying requires another click, so the reader
controls when their credential is used again and the extension does not
repeatedly call a failing endpoint on their behalf. It never retries against
a different provider — see the no-fallback rule in §11.1.

The two-minute bounded provider wait and the 25-second service-worker keepalive
of §5.1 are separate responsibilities. The keepalive keeps Chrome's worker
lifetime from ending a run that is still waiting. It does not change, extend or
shorten the request's own deadline. A wait that expires is still the timeout
case of §17, and the keepalive causes no retry and no fallback.

An abandoned run's request is aborted independently of this deadline.
Abandonment is not a provider timeout and does not create a new reader-facing
failure. The request timeout remains two minutes for every live run.

### 11.6 The model

The model name for the selected provider travels from the settings into that
provider's adapter and appears in the request. **Nothing else in the design
refers to a model**, no prompt is tuned to one, and no behaviour branches on
which one is configured, so changing it is changing a setting (requirements
§14).

Each service publishes its own list of available models. The reader learns
valid names from there. The extension does not fetch any provider's list — it
would be a second call, a second error path and a second failure mode, for a
field a reader sets once.

## 12. The API credential

BYOK, as requirement §15 requires, for whichever provider the reader uses. The
design has one place each provider's credential lives and one place it goes.

### 12.1 Where it is kept

**`chrome.storage.local`**, in the reader's own browser profile. Each
provider's credential is stored under its own key (§13), independent of the
others.

| Considered | Decision |
|---|---|
| `chrome.storage.local` | **chosen.** It stays on the machine it was entered on |
| `chrome.storage.sync` | rejected. It would replicate a credential through the reader's Google account to every browser they are signed into, which is a decision this project should not make on their behalf — and its per-item quotas are designed for preferences |
| `chrome.storage.session` | rejected for a credential. It is cleared with the browser, and a reader would re-enter it every day |

### 12.2 How it travels

The selected provider's credential is read by the service worker, used to
build that provider's one authentication header or field, and dropped. It is
**never** passed to the injected extraction pass, never sent into the panel or
the page, never written into a URL, never logged, and never included in a
message shown to the reader. It is sent only to that one provider's own
origin, never to any other, whether or not the reader has configured a
credential for them.

The options page is the only document that shows a credential field at all,
and it is an extension document — no web page can read it.

### 12.3 What this does not promise

**A credential held by a browser extension is not a secret kept from the
person at the keyboard.** Whoever controls the profile can read extension
storage, and no arrangement inside an unpacked extension changes that.

What §15 of the requirements actually demands is achievable and is what this
design delivers: no credential is in the source, in the repository, or in
anything distributed, and none is ever sent to a server belonging to this
project — because there is none. Encrypting storage with a key that must
itself live in the same profile would add ceremony without adding a
guarantee, and is not part of this design.

## 13. Settings

| Setting | Held in | Notes |
|---|---|---|
| the selected provider | `storage.local` | absent, non-string or unrecognized resolves to the Sakura AI Engine (§14) |
| the Sakura AI Engine API token | `storage.local` | entered by the reader. No default |
| the Sakura AI Engine model | `storage.local` | a documented default, so a reader who sets only a token can run |
| the OpenAI API key | `storage.local` | entered by the reader. No default. Independent of the other providers' credentials |
| the OpenAI model | `storage.local` | a documented default of its own |
| the Claude (Anthropic) API key | `storage.local` | entered by the reader. No default. Independent of the other providers' credentials |
| the Claude model | `storage.local` | a documented default of its own |
| the Kimi (Moonshot AI) API key | `storage.local` | entered by the reader. No default. Independent of the other providers' credentials |
| the Kimi model | `storage.local` | a documented default of its own |
| the Japanese summary preference | `storage.local` | a boolean, off by default, shared by every provider, and saved independently of the provider selection and of any provider's credential or model |
| the diagnostic recording preference | `storage.local` | a boolean, off by default and off for any stored value but `true`, saved independently of every other setting, and read once when a run begins, so a change reaches only the next run |

Reading these stored values back when the options page opens is its own
initializing phase, distinct from any later change the reader makes. A
provider-scoped save or delete, a provider switch, or a change to the Japanese
summary preference is never carried out against a value this phase has not yet
confirmed: the page accepts none of them until that initial read has finished
(the diagnostic recording preference is read on its own, after these, and
accepts no change until its own read has finished), so a change can never land
against the wrong provider's keys for having started too early, and the initial
read — however late it actually finishes — can never undo a change the reader
completed after it.

**That is the whole of the settings.** The endpoint, the timeout, the size
budget, the minimum length and the prompt are design constants and resources,
not knobs: none of them is something a reader has the information to choose, and
each one exposed would be a second decision on a path that requirement §9 asks
to keep to one. Each provider's credential and model are independent of the
others: selecting a different provider, or saving or deleting one provider's
credential, never touches another provider's stored settings.

## 14. State

Four states, exactly those of requirement §17 plus the state before anything has
happened:

```text
  not run yet ──> in progress ──┬──> succeeded ──┐
                                └──> failed ─────┤
                                                 │
        (the reader asks again) <────────────────┘
```

State belongs to a tab, so that summarizing one page does not disturb what
another tab is showing.

- **The service worker sets it**. The panel reads it and renders it.
- **It is kept in `chrome.storage.session`**, which is held in memory and
  cleared when the browser closes. This survives the service worker being
  terminated mid-life, which Manifest V3 permits at any time, so the panel can
  be reopened and still show the last result.
- **Stored state is discarded from the old page identity** on closure, when
  Chrome reports either that the tab has started loading or that its URL has
  changed, and on Chrome replacing the tab identity. A URL-change notification
  is used only as a lifecycle signal: its value is never read, stored or
  compared. A replacement never moves or copies old state to the added
  identity. An added identity with no state of its own is "not run yet", the
  same as any tab never summarized.
- **No summary and no page text is written to disk by this design**, which is
  what §16 requires of it.

**Diagnostics are a second, optional session record of the same tab.** When
the preference in §13 was on at the start of a run, the worker keeps, in
`chrome.storage.session` under a key of its own for that tab, an ordered list
of what the run did: the step reached (settings, prompt, extraction,
shaping), the split into parts, each request with its purpose (page, part or
integration), its position and depth, its outcome and error kind, and
timings and sizes. The events are built only from facts the worker already
has at the step in question, from a fixed vocabulary and integers. Nothing
free-form can enter them. A locally generated opaque run identity associates
the separate record with the state. The record is not part of the run state
and is never an input to whether a run succeeded or failed.

- Cleanup is requested on closure, navigation and replacement, and by the
  next run of the tab. A record left behind by a failed cleanup is hidden
  unless it matches the confirmed run.
- Diagnostic writes and cleanup have their own per-tab ordering, independent
  of run state. Writes coalesce while one is in flight. The run does not
  wait for diagnostic storage, and a completed run can finish saving its
  record until a lifecycle event or a later run retires its identity.
- A diagnostic record is shown only alongside a confirmed state of that
  same run. A missing, invalid or unmatched identity hides it, even when
  storage still holds the record.
- Its size is bounded. When a bound is reached later events are counted
  rather than kept, room is always left for the final result, and the panel
  says that the record is incomplete and what was observed last. The bounds
  are chosen from measured sizes of long runs (see the detailed design).
- A record that is missing, stale in storage or cannot be written is not an
  error of the run. If the worker is terminated mid-run, the matching record
  that had reached storage is what the reader sees, and a missing result is
  reported as missing, not explained.

No state management framework, no store, no persisted history. The panel asks
for the current state when it opens and is told when it changes.

## 15. The flow of one summary

```text
  reader                action        service worker      tab      selected provider
    │                     │                 │              │             │
    │ clicks ────────────>│                 │              │             │
    │                     │ ── run ────────>│              │             │
    │      panel opens <──┘                 │              │             │
    │                                       │ state: in progress         │
    │                                       │              │             │
    │                                       │ read provider, credential, │
    │                                       │ model, Japanese preference │
    │                                       │ check optional permission  │
    │                                       │              │             │
    │                                       │ inject ─────>│             │
    │                                       │<── blocks ───┤             │
    │                                       │              │             │
    │                                       │ shape                      │
    │                                       │ build prompt               │
    │                                       │                            │
    │                                       │ ── dispatch to one adapter ─>
    │                                       │<────────── summary ─────────
    │                                       │                            │
    │                                       │ state: succeeded           │
    │<──────────── the panel renders it ────┘                            │
```

Read as the steps of requirement §9 and of this task's brief:

1. the reader is on a page,
2. the reader clicks the action — the only trigger there is,
3. the provider, its credential and model, and the Japanese preference are
   fixed for the whole of this run (§14),
4. the extraction pass is injected once and returns blocks (§8),
5. shaping produces the material (§9),
6. the prompt is assembled from the resource and the material (§10),
7. the request goes to the one selected provider with the reader's own
   credential for it, through the dispatcher and its one adapter (§11, §12),
8. the summary comes back and is validated as usable (§11.3),
9. the panel renders it beside the page (§7).

Any step may end the run instead, and every way it can is in §17. When
diagnostics were on at step 3, each of these steps and each request of step 7
also leaves one non-text event in the tab's diagnostic record (§14), beside
and not part of the run.

## 16. Privacy design

The requirements' privacy properties are structural here rather than
promissory:

| Requirement | What makes it true |
|---|---|
| a page is read only when a summary is asked for | no declared content script. The tab-lifecycle housekeeping listeners for navigation, closure and replacement read no page, hold no URL and start no run — navigation is recognized from Chrome's loading or URL-change notification, without reading the URL value — and injection happens only after the click's still-current run identity reaches the run |
| no page but the target is touched | the run reads one tab, the one `activeTab` was granted for |
| no browsing history is collected | no `history` or `tabs` permission, and nothing records a URL beyond the state of the run |
| no page text reaches a server of this project's | there is no such server. The only outbound origins are the four supported providers', one required and three optional, and the dispatcher sends to exactly the one selected |
| no summary is stored in a cloud | the result lives in session state and is gone when the browser closes |
| no credential reaches a server of this project's | each provider's credential is in one header or field, to that provider's one origin |
| the optional diagnostic record leaks nothing | its events admit only a fixed vocabulary and integers, so no credential, provider, model, page text, title, address, prompt, request, response or exception can enter it. It stays in session storage per tab and is sent nowhere |

**What is sent to the selected AI provider is the shaped text of the page the
reader asked about, together with the instruction.** That is the point of the
extension, it is not incidental, and the README must say so plainly to a
reader deciding whether to install it. This design makes no attempt to
obscure it, and it makes no claim about what a provider itself does with what
it receives beyond what this project itself sends and stores, which is
nothing.

## 17. Errors

Every failure ends the run, sets the failed state, and shows the reader one
message that names the cause and what would address it. There is no error
taxonomy beyond this table, and no failure is silent.

| Situation | Detected in | What the reader is told |
|---|---|---|
| no credential configured for the selected provider | the service worker, before extraction | that a credential is needed, with the way to the options page |
| the credential was rejected | the adapter, from the authentication failure | that the selected provider refused the credential, and to check it |
| the request could not be made | the adapter, from the transport failure | that the selected provider could not be reached |
| the request timed out | the adapter's bounded wait (common to every adapter) | that it took too long, and that trying again is reasonable |
| the endpoint returned an error | the adapter, from the answer | that the selected provider reported an error, and which kind it was |
| an optional-permission provider's permission is missing | the service worker, before extraction | that a browser permission is missing, with the way to settings to grant it again |
| the page could not be read | the service worker, from the injection failing | that the content of this page could not be obtained |
| not enough text | shaping (§9.2) | that this page has too little text to summarize |
| the content is too large to process | the staged summarizer safety bound, or an adapter from a provider context-length refusal | that this page is too large to process |
| no usable summary in the answer | the adapter (§11.3) | that no summary came back, and that trying again is reasonable |
| an unexpected internal failure | the service worker's top-level failure boundary | that the extension failed to complete the run, and that trying again is reasonable |

Two rules hold across the table.

- **A message names the cause, not the internals.** No status line, no response
  body, no credential, no stack. The opt-in diagnostics may show a numeric
  status, and nothing else of the response.
- **Distinguishable causes stay distinguishable** (requirements §18): "no
  credential" and "credential rejected" lead to different actions, so they are
  never merged into one message about the API. Every message names "the
  selected AI provider" rather than assuming which one it is.

## 18. Security design

Five measures, each in one place.

- **Least privilege, structurally.** §6. The extension can reach the tab it was
  invoked on and, per run, the one API origin of the selected provider. There
  is no configuration that widens any of that, and no run ever sends to more
  than one of the four origins.
- **The page's text is material.** It is quoted into the prompt as the thing
  being summarized and delimited from the instruction (§10.3), for every
  provider's adapter alike. A sentence in a page that addresses a model is
  text being summarized.
- **Nothing from the page or the model becomes markup.** The panel puts text
  into the document as text, never as HTML. The initial version therefore needs
  no sanitizer and renders no Markdown — a decision that removes a class of
  problem instead of defending against it.
- **No remote code, by construction.** Manifest V3's extension CSP forbids
  remote script and `eval`. This design adds nothing that would need either. The
  panel and the options page load only resources packaged with the extension.
  Nothing fetched from any provider is ever executed. No provider SDK is used.
  Every adapter speaks its provider's HTTP API directly with the browser's own
  `fetch`.
- **Each credential is handled as in §12**, and the one origin it may be sent
  to is fixed in its own adapter, not in a setting, so no configuration can
  redirect it to another host. The request itself is sent so that a redirect
  answer is never followed, to the same origin or to another one, so not even
  a provider's reply can carry the credential on to a second address.

The measures are sized to what this is: a personal extension, loaded unpacked,
holding one credential that its own reader owns. **No key ceremony, no
integrity mechanism and no policy engine appears here**, because none of them
would defend against anything this design is actually exposed to.

## 19. What is not built

Requirement §23 lists what this version excludes, and **none of it is
prepared for here.** In particular this design has no seam kept open for a
backend, no account model waiting to be filled in, no storage schema for a
summary history, no retrieval or embedding stage, no scheduling, no
cross-page state, no standalone translation path, and no second
summarization mode. The Japanese summary preference (§13) is not an
exception to the last two: it adds no translation result separate from the
summary, and no mode besides the one summarization instruction the design
already has — it only fixes which language that one instruction writes in.

Nor is there a seam for a fifth provider, a custom or reader-editable
endpoint, a generic OpenAI-compatible or cloud-vendor-specific provider
beyond the four named in §11, a model-list fetch for any of them, or a
fallback, race or comparison between providers. The dispatcher in §11.1
selects one adapter and calls it. There is no path from there to a second
one.

Where a decision above could have left room for one of those and chose not to —
the fixed set of origins in §6, the refusal rather than truncation in §9.3, the
session state in §14, the no-fallback rule in §11.1 — that is the reason.

## 20. Mapping to the requirements

| Requirement | Where it is met |
|---|---|
| §7 Chrome, unpacked from a clone | the manifest and the absence of a build step, §4 |
| §8 general pages, extraction not promised | the generic ladder in §8.3 and the statement in §8.5 |
| §9 only on request, and one operation | no content script and injection on the click, §2 and §5.2. The single action, §7.2 |
| §10 what is taken and what is left out | the block kinds in §8.1 and the exclusions in §8.2 |
| §11 what a summary keeps | the prompt's principles in §10.1, applied without a classifier, §10.2 |
| §12 semantic compression, no fixed length | §10.1, and the refusal to truncate in §9.3 |
| §13 read beside the page | the side panel and the reasoning in §7.1 |
| §14 four AI providers, one per run, model interchangeable | the dispatcher and adapters in §11, the model as a setting in §11.6 and §13 |
| §15 the API credential, independent per provider | storage and travel in §12, its limits in §12.3, independence in §13 |
| §16 privacy | the structural table in §16, and no backend anywhere in §3 |
| §13.2 diagnostics | the preference in §13, the optional session record in §14, its display in §7.3 |
| §17 the state of a run | the four states and their home in §14 |
| §18 errors, distinguishable | the table in §17 |
| §19 maintainability | four modules with one direction of dependency, §2 and §4, and the prompt as a resource, §10 |
| §20 simplicity | one action in §7.2, the settings of §13 and no build step in §4 |
| §23 out of scope | §19 |
| §24 acceptance conditions | conditions 1 and 4 by §4–§7, 2–3 by §13 and §14, 5 by §2 and §5.2, 6 by §8, 7 by §11, 8 by §10 and §11, 9 by §7.3, 10 by §14, 11 by §17, 12–13 by §12 and §16, 14 by the README work that requirement §21.1 records |
