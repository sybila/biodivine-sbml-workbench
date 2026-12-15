/**
 * The "About this library" page (task C9 part 2, workbench spec section 8 F-SHOWCASE, section
 * 7.1: the top bar carries it).
 *
 * What it states, and where each fact comes from:
 *
 *  - what `biodivine-lib-sbml` is, with a docs.rs link (the link the spec names; `rel` per the
 *    section 10.3 rule for outbound links);
 *  - **the version compiled into the app** — from the build, not hardcoded: the `read.libraryInfo`
 *    protocol message reads the wasm module's `libraryVersion()` export, whose constant
 *    `wasm/build.rs` derived from `Cargo.lock` (the test compares it against cargo's own
 *    metadata, `web/tests/libraryVersion.test.ts`);
 *  - **the package coverage numbers** — from the rule table AT RUNTIME (`read.rules`, grouped by
 *    `lib/rules.ts`'s `groupRulesByPackage`, the same derivation as the overview's coverage box);
 *  - a "how this app uses the library" section with real Rust and JS snippets. These are PROSE
 *    snippets of the calls the app actually makes (the worker's `DocumentSession` and the
 *    `wasm/src/edit.rs` helpers); the no-hand-written-snippets rule of section 8 F-SHOWCASE
 *    governs the API PEEK (the inspector's manifest-driven generator, task C9 part 2), not this
 *    page's prose.
 *
 * The page needs NO open document: the version and the rule table come from the wasm module
 * itself, so `#/about` renders from the welcome screen too.
 */

import { useEffect, useState } from 'react';
import styles from './views.module.css';
import { fetchLibraryVersion } from '../lib/libraryInfo';
import { fetchRules, groupRulesByPackage } from '../lib/rules';
import type { RuleInfo } from '../protocol/messages';

/** The library's canonical pages (its `Cargo.toml` `repository` field and the docs.rs link the
 *  spec names). Outbound links carry `rel="noopener noreferrer"` (section 10.3). */
const DOCS_RS_URL = 'https://docs.rs/biodivine-lib-sbml';
const REPOSITORY_URL = 'https://github.com/sybila/biodivine-lib-sbml';

/** The "how this app uses the library" snippets. PROSE (see the module page): each one mirrors a
 *  call the app really makes — the worker's `DocumentSession` (`web/src/worker/document.ts`) and
 *  the app's own Rust helpers (`wasm/src/edit.rs`). */
const USAGE_SNIPPETS: ReadonlyArray<{
  title: string;
  blurb: string;
  language: string;
  code: string;
}> = [
  {
    title: 'Read, validate and write a document',
    blurb:
      'The worker\u2019s session reads the text the user opened, validates it and serialises it back. Every issue carries a handle to the element it concerns — that is what the issues panel links against.',
    language: 'rust',
    code: `let doc = Sbml::read_str(text)?;          // never panics on broken input
let issues = doc.validate();              // SbmlIssue[] — rule, kind, severity, element
let xml_out = doc.to_xml_string()?;       // content-preserving; formatting inside tags is normalised`,
  },
  {
    title: 'Typed access to the object model',
    blurb:
      'The typed object model (Level 3) is reached through the document: lists of compartments, species, reactions, and the package types. The inspector\u2019s forms and tables are generated from the manifest of these very classes.',
    language: 'rust',
    code: `let model = doc.model().get().expect("the document has a <model>");
let species_list = model.species().get().expect("the model has a listOfSpecies");
let glucose = species_list.get_checked(0).expect("the list has an item 0");
let amount = glucose.initial_amount().get();   // Option<f64>`,
  },
  {
    title: 'The same access from JavaScript (the thin bindings)',
    blurb:
      'The binding layer mirrors the library one class per type, camelCase, no panics across the boundary — this is the JS the UI thread would run inside the worker (the UI thread itself never loads the wasm module).',
    language: 'js',
    code: `const doc = SbmlDocument.read(text);
const issues = doc.validate();               // plain records after the worker\u2019s read-convert-drop
const model = doc.model();                   // Model | null
const first = model?.getSpeciesList()?.get(0);
const amount = first?.getInitialAmount();    // number | undefined; a malformed value throws, it never traps`,
  },
  {
    title: 'Read a broken document, repair it in place',
    blurb:
      'The design the whole app showcases: a document the validator rejects opens normally, the offending element is addressable, and edits go through typed intents that the library applies and re-validates — the repair walkthrough (the gallery\u2019s "Fix a broken model") drives exactly this loop.',
    language: 'rust',
    code: `let doc = Sbml::read_str(text)?;
let model = doc.model().get().expect("the document has a <model>");
let cell = model
    .compartments().get().expect("the model has a listOfCompartments")
    .get_checked(0).expect("the list has an item 0");
cell.constant().set(&true);                 // typed write on a required property
let repaired = doc.to_xml_string()?;
Sbml::read_str(&repaired)?.validate();      // re-validated; no panic on the way`,
  },
  {
    title: 'Formulas as text (the infix bridge)',
    blurb:
      'The formula editor round-trips MathML through the library\u2019s libSBML-L3-syntax printer and parser: the editor shows infix text with error spans, and Apply attaches the parsed tree in one transaction — the app\u2019s own Rust helper does the attaching (the same `math::infix` functions the binding layer\u2019s `MathNode` bridge calls).',
    language: 'rust',
    code: `// wasm/src/edit.rs, op_set_math — one edit.setMath transaction:
let expression = infix::parse(&xml_document, infix_text)?;  // errors carry character spans
let formula = Math::new(xml_document, expression);
set_math_holder(&target, field)?;                            // the site\u2019s <math> child`,
  },
  {
    title: 'References and renaming everywhere',
    blurb:
      'The identifier-reference module powers "Used by" and the rename refactoring: every site of an identifier — including the <ci> texts inside formulas — is found and, on rename, rewritten in ONE transaction.',
    language: 'js',
    code: `const sites = doc.referencesTo("glucose");   // every element + attribute referring to it
const changes = doc.renameSid("glucose", "D_Glucose");  // one transaction; refuses invalid/taken ids`,
  },
];

export function AboutView() {
  const [version, setVersion] = useState<string | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [rules, setRules] = useState<RuleInfo[] | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);

  // Both reads are worker reads; the version is cached module-side (lib/libraryInfo.ts), the rule
  // table too (lib/rules.ts). A failure is shown honestly and retried on the next mount.
  useEffect(() => {
    let live = true;
    fetchLibraryVersion()
      .then((value) => {
        if (live) setVersion(value);
      })
      .catch((error: unknown) => {
        if (live) setVersionError(error instanceof Error ? error.message : String(error));
      });
    fetchRules()
      .then((table) => {
        if (live) setRules(table);
      })
      .catch((error: unknown) => {
        if (live) setRulesError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className={styles.views} data-testid="about-page">
      <section className={styles.card} aria-label="About the library">
        <h1 className={styles.cardTitle}>About this library</h1>
        <p>
          This workbench is powered by{' '}
          <a href={REPOSITORY_URL} rel="noopener noreferrer" target="_blank">
            <code>biodivine-lib-sbml</code>
          </a>
          , a Rust library that reads, edits and validates SBML (Systems Biology Markup Language)
          documents: a typed object model for the Level 3 core and its packages, a validator whose
          every issue points at the offending element, and the &ldquo;read a broken document, repair
          it in place&rdquo; design this app showcases. Its API documentation lives on{' '}
          <a
            href={DOCS_RS_URL}
            rel="noopener noreferrer"
            target="_blank"
            data-testid="about-docs-link"
          >
            docs.rs
          </a>
          .
        </p>
        <p>
          The library is compiled to WebAssembly and runs entirely in this page&rsquo;s worker — no
          model ever leaves your machine unless you save or share it.
        </p>
      </section>

      <section className={styles.card} aria-label="Compiled version">
        <h2 className={styles.cardTitle}>What is compiled into this app</h2>
        <dl className={styles.kv}>
          <dt>biodivine-lib-sbml</dt>
          <dd data-testid="about-library-version">
            {versionError !== null ? (
              <span role="alert">The version could not be read ({versionError}).</span>
            ) : version === null ? (
              'Reading the version compiled into the app…'
            ) : (
              <>
                <strong className={styles.mono}>{version}</strong>{' '}
                <span className={styles.aboutTag}>from the build</span> — the version cargo resolved
                for this very build (wasm/Cargo.lock), baked in by the crate&rsquo;s build script;
                not a hardcoded string.
              </>
            )}
          </dd>
          <dt>binding layer</dt>
          <dd>
            <code>biodivine-lib-sbml-wasm-sys</code> — the thin <code>wasm-bindgen</code> mirror
            (one JS class per library type, camelCase, no panics across the boundary), built from
            the same checkout as the library above.
          </dd>
          <dt>this app</dt>
          <dd>
            SBML Workbench <span className={styles.mono}>0.1.0</span> — a development build; the
            library checkout sits on the <code>integration/workbench</code> branch of its
            repository.
          </dd>
        </dl>
      </section>

      <section className={styles.card} aria-label="Rule coverage">
        <h2 className={styles.cardTitle}>What the validator checks</h2>
        {rulesError !== null ? (
          <p>The rule table could not be read ({rulesError}).</p>
        ) : rules === null ? (
          <p>Reading the rule table…</p>
        ) : (
          <>
            <p data-testid="about-rule-total">
              The library implements <strong>{rules.length} rules</strong>, grouped by the package
              they belong to (the same rule table the issues panel explains every issue with):
            </p>
            <ul className={styles.ruleCoverageList} data-testid="about-rule-coverage">
              {groupRulesByPackage(rules).map((entry) => (
                <li key={entry.packageName}>
                  <span className={styles.mono}>{entry.packageName}</span>: {entry.count} rule
                  {entry.count === 1 ? '' : 's'}
                </li>
              ))}
            </ul>
            <p className={styles.coverageNote}>
              It does <strong>not</strong> perform unit-consistency or modelling-practice checks
              (the spec&rsquo;s `consistency` and `modeling` rules), and it does not model every
              package — the `unmodelled-package` and `unmodelled-level` diagnostics name what was
              skipped for a document. A report without issues means{' '}
              <em>no issues found by the checks this library implements</em>, not a guarantee about
              the model.
            </p>
          </>
        )}
      </section>

      <section className={styles.card} aria-label="How this app uses the library">
        <h2 className={styles.cardTitle}>How this app uses the library</h2>
        <p>
          Real calls from the code you are looking at — the worker&rsquo;s document session, the
          binding layer it drives, and the app&rsquo;s own Rust helpers. (The inspector&rsquo;s
          &ldquo;&lt;/&gt;&rdquo; toggle generates per-object snippets from the manifest instead.)
        </p>
        {USAGE_SNIPPETS.map((snippet) => (
          <div key={snippet.title}>
            <h3 className={styles.sectionTitle}>{snippet.title}</h3>
            <p>{snippet.blurb}</p>
            <pre data-testid={`about-snippet-${slug(snippet.title)}`}>
              <code>{snippet.code}</code>
            </pre>
          </div>
        ))}
      </section>
    </div>
  );
}

/** A stable, readable test id from a snippet title. */
function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}
