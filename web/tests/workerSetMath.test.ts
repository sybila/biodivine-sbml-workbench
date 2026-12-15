/**
 * The worker's formula editing (task C5 acceptance criteria; workbench spec sections 4.3, 4.6
 * and 8 F-MATH/F-EDIT) — the worker half.
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module in Node
 * (the `workerEdits.test.ts` pattern), so what is pinned here is the code path the UI's worker
 * runs:
 *
 *  1. **the field-aware setMath** (the C5 advisor's condition): the op replaces/creates the
 *     `<math>` child with the right MathML namespace for EACH formula-site type — a kinetic law
 *     (container created when the reaction lacks one), a rule, an initial assignment, a
 *     constraint, an event trigger, an event assignment — and refuses a `setMath` addressed at
 *     an element that is not a formula site, or addressed with an unknown field;
 *  2. **Apply is exactly ONE transaction**: the history depth grows by exactly one, one undo
 *     restores the prior formula text (structurally), and the re-applied redo matches;
 *  3. **the diagnostics** (`edit.checkMath`): clean text answers no errors and the preview tree;
 *     broken text answers the parser's findings with spans that SLICE the offending characters
 *     out of the text — including a non-ASCII case, proving the A3 bridge's UTF-16 offset
 *     decision survives into the editor's units;
 *  4. **the autocomplete scope** (`read.mathScope`): data-driven from the object index, with the
 *     kinetic law's OWN local parameters added for that law only — a local parameter of one law
 *     is NOT offered for another reaction (the advisor's negative case).
 *
 * The exhaustive infix → apply → re-read sweep over the pinned 235/226/9 census is
 * `formulaSweep.test.ts`; this file pins the mechanics.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { editResultSchema } from '../src/protocol/messages';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

let loaded = false;
async function ensureModule(): Promise<void> {
  if (loaded) {
    return;
  }
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  loaded = true;
}

/** A small self-authored L3V2 document carrying EVERY formula site the setMath op knows, each
 *  with a distinguishable starting formula, plus two reactions whose kinetic laws carry their own
 *  local parameters (the autocomplete scope's negative case). Self-authored for this repository
 *  (MIT, like the rest of it); no third-party licence chain. */
const SITES = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="sites" name="Formula sites (self-authored)">
    <listOfCompartments>
      <compartment id="cell" name="cell" constant="true" size="1"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="s1" name="Substrate" compartment="cell" initialConcentration="1" hasOnlySubstanceUnits="false" boundaryCondition="false" constant="false"/>
      <species id="s2" name="Product" compartment="cell" initialConcentration="0" hasOnlySubstanceUnits="false" boundaryCondition="false" constant="false"/>
    </listOfSpecies>
    <listOfParameters>
      <parameter id="k1" name="rate one" value="0.5" constant="false"/>
      <parameter id="p_other" value="1" constant="false"/>
    </listOfParameters>
    <listOfFunctionDefinitions>
      <functionDefinition id="fd1" metaid="fd1">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <lambda>
            <bvar><ci>x</ci></bvar>
            <ci>x</ci>
          </lambda>
        </math>
      </functionDefinition>
    </listOfFunctionDefinitions>
    <listOfRules>
      <rateRule id="rule_rate" metaid="rule_rate" variable="s1">
        <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>1</cn></math>
      </rateRule>
      <assignmentRule id="rule_assign" metaid="rule_assign" variable="p_other">
        <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>2</cn></math>
      </assignmentRule>
    </listOfRules>
    <listOfInitialAssignments>
      <initialAssignment id="init_s2" metaid="init_s2" symbol="s2">
        <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>3</cn></math>
      </initialAssignment>
    </listOfInitialAssignments>
    <listOfConstraints>
      <constraint id="con_1" metaid="con_1">
        <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>4</cn></math>
      </constraint>
    </listOfConstraints>
    <listOfReactions>
      <reaction id="r1" name="Reaction one" reversible="false">
        <listOfReactants>
          <speciesReference species="s1" constant="false" stoichiometry="1"/>
        </listOfReactants>
        <kineticLaw>
          <math xmlns="http://www.w3.org/1998/Math/MathML"><apply><times/><ci>k1</ci><ci>s1</ci></apply></math>
          <listOfLocalParameters>
            <localParameter id="kloc1" name="local one" value="2"/>
          </listOfLocalParameters>
        </kineticLaw>
      </reaction>
      <reaction id="r2" name="Reaction two" reversible="false">
        <listOfProducts>
          <speciesReference species="s2" constant="false" stoichiometry="1"/>
        </listOfProducts>
        <kineticLaw>
          <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>5</cn></math>
          <listOfLocalParameters>
            <localParameter id="kloc2" value="3"/>
          </listOfLocalParameters>
        </kineticLaw>
      </reaction>
      <reaction id="r3" name="Reaction without a law" reversible="true"/>
    </listOfReactions>
    <listOfEvents>
      <event id="ev_1" metaid="ev_1" useValuesFromTriggerTime="true">
        <trigger id="trig_1" metaid="trig_1" initialValue="false" persistent="false">
          <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>6</cn></math>
        </trigger>
        <listOfEventAssignments>
          <eventAssignment id="ea_1" metaid="ea_1" variable="s2">
            <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>7</cn></math>
          </eventAssignment>
        </listOfEventAssignments>
      </event>
    </listOfEvents>
  </model>
</sbml>`;

// The structural path convention (C0): every non-root segment is `tagName[index]`, the index
// among the parent's element children — NOT among same-name siblings. The model's children in
// order: listOfCompartments[0], listOfSpecies[1], listOfParameters[2],
// listOfFunctionDefinitions[3], listOfRules[4], listOfInitialAssignments[5],
// listOfConstraints[6], listOfReactions[7], listOfEvents[8].
const P = {
  rateRule: 'sbml/model[0]/listOfRules[4]/rateRule[0]',
  assignmentRule: 'sbml/model[0]/listOfRules[4]/assignmentRule[1]',
  initialAssignment: 'sbml/model[0]/listOfInitialAssignments[5]/initialAssignment[0]',
  constraint: 'sbml/model[0]/listOfConstraints[6]/constraint[0]',
  reaction1: 'sbml/model[0]/listOfReactions[7]/reaction[0]',
  reaction2: 'sbml/model[0]/listOfReactions[7]/reaction[1]',
  reaction3: 'sbml/model[0]/listOfReactions[7]/reaction[2]',
  // r1's children: listOfReactants[0], kineticLaw[1].
  kineticLaw1: 'sbml/model[0]/listOfReactions[7]/reaction[0]/kineticLaw[1]',
  // The event's children: trigger[0], listOfEventAssignments[1] (SBML gives the event a single
  // direct <trigger>).
  trigger: 'sbml/model[0]/listOfEvents[8]/event[0]/trigger[0]',
  event: 'sbml/model[0]/listOfEvents[8]/event[0]',
  eventAssignment:
    'sbml/model[0]/listOfEvents[8]/event[0]/listOfEventAssignments[1]/eventAssignment[0]',
  species1: 'sbml/model[0]/listOfSpecies[1]/species[0]',
  functionDefinition: 'sbml/model[0]/listOfFunctionDefinitions[3]/functionDefinition[0]',
};

async function openSites(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(SITES);
  return session;
}

/** The `<math>` child's XML of the element at `path` (re-read from the session's document).
 *  The session's reads answer the result directly and THROW on a failure (the worker maps the
 *  thrown error to the protocol's envelope), so a missing field is an assertion, not a branch. */
async function mathXmlOf(session: DocumentSession, path: string, field = 'math'): Promise<string> {
  const object = await session.object({ path });
  const found = object.mathFields.find((candidate) => candidate.field === field);
  expect(found, `${path} should carry a ${field} field`).toBeDefined();
  return (found as { xml: string }).xml;
}

describe('the C5 formula editing (task GC5)', () => {
  beforeAll(ensureModule);

  describe('the field-aware setMath (each formula-site type)', () => {
    it('creates the kinetic law of a reaction that has none, with the MathML namespace', async () => {
      const session = await openSites();
      const result = await session.setMath({ path: P.reaction3 }, 'kineticLaw.math', 'k1 * s1');
      expect(editResultSchema.parse(result)).toEqual(result);
      expect(result.path).toBeNull();
      expect(result.historyDepth).toBe(2); // the opened baseline plus this transaction
      const xml = await mathXmlOf(session, P.reaction3, 'kineticLaw.math');
      // The `<math>` carries the MathML namespace declaration (the library's own `Math` type
      // puts it there and nowhere else) and the parsed formula.
      expect(xml).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
      expect(xml).toContain('<ci>k1</ci>');
      // And the document re-reads and validates: the formula references declared identifiers.
      const serialized = session.serialize();
      // The op created the `<kineticLaw>` container around the new formula.
      expect(serialized).toContain('<kineticLaw>');
      const validate = await (async () => {
        const probe = sbml.SbmlDocument.read(serialized);
        try {
          return probe.validate().length;
        } finally {
          probe.free();
        }
      })();
      expect(validate, 'the edited document validates without issues').toBe(0);
    });

    it('replaces the math of a rate rule, an assignment rule, an initial assignment, a constraint, a trigger and an event assignment', async () => {
      const session = await openSites();
      const cases: Array<{ path: string; field: string; text: string; expect: string }> = [
        { path: P.rateRule, field: 'math', text: 'k1 * s1', expect: '<ci>s1</ci>' },
        {
          path: P.assignmentRule,
          field: 'math',
          text: 's1 + 2',
          expect: '<cn type="integer">2</cn>',
        },
        { path: P.initialAssignment, field: 'math', text: 'p_other', expect: '<ci>p_other</ci>' },
        { path: P.constraint, field: 'math', text: 's1 <= s2', expect: '<apply><leq/>' },
        { path: P.trigger, field: 'math', text: 's1 > 0', expect: '<apply><gt/>' },
        {
          path: P.event,
          field: 'trigger.math',
          text: 's2 >= 1',
          expect: '<apply><geq/>',
        },
        { path: P.eventAssignment, field: 'math', text: 's1 * 2', expect: '<ci>s1</ci>' },
        { path: P.kineticLaw1, field: 'math', text: 'kloc1 * s1', expect: '<ci>kloc1</ci>' },
      ];
      for (const testCase of cases) {
        await session.setMath({ path: testCase.path }, testCase.field, testCase.text);
        const xml = await mathXmlOf(session, testCase.path, testCase.field);
        expect(xml, testCase.text).toContain(testCase.expect);
        expect(xml, testCase.text).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
      }
      // Every site kept exactly ONE math child, and the document still validates.
      const serialized = session.serialize();
      const mathCount =
        (serialized.match(/<math /g) ?? []).length + (serialized.match(/<math>/g) ?? []).length;
      expect(mathCount, 'one math per site (the SITES document has 9 sites)').toBe(9);
      const probe = sbml.SbmlDocument.read(serialized);
      try {
        expect(probe.validate().length).toBe(0);
      } finally {
        probe.free();
      }
    });

    it('refuses a setMath addressed at an element that is not a formula site, or with an unknown field', async () => {
      const session = await openSites();
      // The session layer THROWS (the worker's `rethrowEditError` maps the helper's failure onto
      // the protocol's error classes); the dispatch's typed envelope is pinned in protocol tests.
      await expect(session.setMath({ path: P.species1 }, 'math', '1')).rejects.toThrow(
        /not a formula site/,
      );
      await expect(session.setMath({ path: P.rateRule }, 'formula', '1')).rejects.toThrow(
        /unknown formula field/,
      );
      // The refusal moved nothing: the history and the formula are untouched.
      const history = session.historyState();
      expect(history.depth).toBe(1); // the baseline only
      expect(history.canUndo).toBe(false);
      const xml = await mathXmlOf(session, P.rateRule);
      expect(xml).toContain('<cn>1</cn>');
    });
  });

  describe('Apply is exactly one transaction', () => {
    it('the history depth grows by one; one undo restores the prior formula; redo re-applies it', async () => {
      const session = await openSites();
      // The history holds the opened baseline as its first snapshot (the depth counts the
      // current state included).
      expect(session.historyState().depth).toBe(1);

      const applied = await session.setMath({ path: P.rateRule }, 'math', 'k1 * s1 + 2');
      expect(applied.historyDepth).toBe(2);
      expect(applied.canUndo).toBe(true);
      expect(applied.canRedo).toBe(false);

      const undone = await session.undo();
      // Undo moves the cursor; the snapshots stay (that is what redo walks).
      expect(undone.historyDepth).toBe(2);
      expect(undone.canUndo).toBe(false);
      expect(undone.canRedo).toBe(true);
      // The prior formula is back: the rate rule's math prints `1` again (the SITES starting text).
      const restored = await mathXmlOf(session, P.rateRule);
      expect(restored).toContain('<cn>1</cn>');
      expect(restored).not.toContain('<ci>s1</ci>');

      await session.redo();
      const reapplied = await mathXmlOf(session, P.rateRule);
      expect(reapplied).toContain('<ci>s1</ci>');
      expect(reapplied).toContain('<ci>k1</ci>');
    });
  });

  describe('the diagnostics (edit.checkMath)', () => {
    it('clean text answers no errors and the preview tree', async () => {
      const session = await openSites();
      const result = session.checkMath('k1 * s1 + 2');
      expect(result.errors).toEqual([]);
      expect(result.tree).not.toBeNull();
      expect(result.tree?.kind).toBe('apply');
    });

    it('broken text answers the findings with spans that slice the offending characters — including a non-ASCII case', async () => {
      const session = await openSites();
      // ASCII: the span slices the offending token.
      const broken = session.checkMath('k1 + (2 *');
      expect(broken.errors.length).toBeGreaterThan(0);
      expect(broken.tree).toBeNull();
      // Non-ASCII: the A3 bridge exposes UTF-16 code-unit offsets; `😀` is four UTF-8 bytes and
      // a surrogate pair (two units). The parser's byte span would be 5..9; the exposed one is
      // 5..7, and slicing the JavaScript string with it yields exactly the character.
      const text = 'k1 + \u{1F600}';
      const spans = session.checkMath(text);
      expect(spans.errors).toHaveLength(1);
      expect(spans.errors[0]?.start).toBe(5);
      expect(spans.errors[0]?.end).toBe(7);
      expect(text.slice(spans.errors[0]?.start ?? 0, spans.errors[0]?.end ?? 0)).toBe('\u{1F600}');
      // And the two-byte (one-unit) Greek case: `α` at offset 5..6.
      const greek = 'k1 + \u03b1 * 2';
      const greekSpans = session.checkMath(greek);
      expect(greekSpans.errors).toHaveLength(1);
      expect(greekSpans.errors[0]?.start).toBe(5);
      expect(greekSpans.errors[0]?.end).toBe(6);
      expect(greek.slice(greekSpans.errors[0]?.start ?? 0, greekSpans.errors[0]?.end ?? 0)).toBe(
        '\u03b1',
      );
    });

    it('unknown identifiers are NOT a syntax error (validation reports them, not the parser)', async () => {
      const session = await openSites();
      const result = session.checkMath('nope_undefined * s1');
      expect(result.errors).toEqual([]);
      expect(result.tree).not.toBeNull();
    });
  });

  describe('the autocomplete scope (read.mathScope)', () => {
    it("offers the model identifiers plus the kinetic law OWN local parameters, and not another law's", async () => {
      const session = await openSites();

      // The model-wide scope of reaction r1: species, parameters, compartments, reactions and
      // the function definition, plus r1's OWN local parameter kloc1 — and NOT r2's kloc2.
      const scope1 = session.mathScope({ path: P.reaction1 });
      const names1 = scope1.identifiers.map((identifier) => identifier.name);
      expect(names1).toContain('s1');
      expect(names1).toContain('s2');
      expect(names1).toContain('k1');
      expect(names1).toContain('p_other');
      expect(names1).toContain('cell');
      expect(names1).toContain('r1');
      expect(names1).toContain('fd1');
      expect(names1).toContain('kloc1');
      expect(names1).not.toContain('kloc2');
      const kinds = new Map(scope1.identifiers.map((i) => [i.name, i.kind]));
      expect(kinds.get('kloc1')).toBe('localParameter');
      expect(kinds.get('s1')).toBe('species');
      expect(kinds.get('fd1')).toBe('functionDefinition');
      // The labels ride along (the object's name when it has one).
      const labels = new Map(scope1.identifiers.map((i) => [i.name, i.label]));
      expect(labels.get('s1')).toBe('Substrate');

      // Addressed at the kinetic law itself: the same local scope.
      const scopeLaw = session.mathScope({ path: P.kineticLaw1 });
      expect(scopeLaw.identifiers.map((i) => i.name)).toContain('kloc1');

      // Addressed at r2: kloc2 in, kloc1 out — the local parameters are scoped to THAT law.
      const scope2 = session.mathScope({ path: P.reaction2 });
      const names2 = scope2.identifiers.map((identifier) => identifier.name);
      expect(names2).toContain('kloc2');
      expect(names2).not.toContain('kloc1');

      // An unresolvable target answers the model-wide scope (the session degrades, not throws).
      const scopeMissing = session.mathScope({
        path: 'sbml/model[0]/listOfReactions[7]/reaction[9]',
      });
      const namesMissing = scopeMissing.identifiers.map((identifier) => identifier.name);
      expect(namesMissing).toContain('s1');
      expect(namesMissing).not.toContain('kloc1');
      expect(namesMissing).not.toContain('kloc2');
    });
  });
});
