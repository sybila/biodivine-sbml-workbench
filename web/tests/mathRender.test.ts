/**
 * The formula renderer's unit tests (task C3, workbench spec section 8 F-MATH). The AC this
 * suite carries: "the renderer handles every operator in `math::MathOperator`" — the sweep below
 * iterates the checked-in `OPERATOR_NAMES` (proven exhaustive over the library by
 * `operatorCoverage.test.ts`), so a new library operator fails the suite until it is covered
 * here AND in the table.
 *
 * Runs in jsdom: the renderer builds real DOM nodes (`createElementNS`), which is also what
 * makes the injection-safety test meaningful — it asserts on the serialized DOM, not on strings.
 */

// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import type { MathJsonNode } from '../src/protocol/messages';
import {
  renderFormula,
  MATHML_NAMESPACE,
  CSYMBOL_CLASS,
  type LabelMode,
} from '../src/math/renderMath';
import { OPERATOR_NAMES, CSYMBOL_URLS } from '../src/math/operatorTable';

const IDS: LabelMode = 'id';

/* -------------------------------------------------------------------------------------------- */
/* Tree builders                                                                                 */
/* -------------------------------------------------------------------------------------------- */

function leaf(kind: string, extra: Partial<MathJsonNode> = {}): MathJsonNode {
  return {
    kind,
    ci: null,
    label: null,
    cn: null,
    cnType: null,
    cnUnits: null,
    csymbol: null,
    csymbolUrl: null,
    children: [],
    ...extra,
  };
}

function ci(name: string, label: string | null = null): MathJsonNode {
  return leaf('ci', { ci: name, label });
}

function cn(value: string, extra: Partial<MathJsonNode> = {}): MathJsonNode {
  return leaf('cn', { cn: value, ...extra });
}

function op(name: string): MathJsonNode {
  return leaf(name);
}

function apply(...children: MathJsonNode[]): MathJsonNode {
  return leaf('apply', { children });
}

function mathRoot(...children: MathJsonNode[]): MathJsonNode {
  return leaf('math', { children });
}

function render(tree: MathJsonNode, labelMode: LabelMode = IDS): Element {
  return renderFormula(tree, { labelMode });
}

function serialize(element: Element): string {
  return new XMLSerializer().serializeToString(element);
}

function localNames(element: Element): string[] {
  const names: string[] = [];
  const walk = (node: Element): void => {
    names.push(node.localName);
    for (const child of node.children) {
      walk(child as Element);
    }
  };
  walk(element);
  return names;
}

/* -------------------------------------------------------------------------------------------- */
/* The exhaustive operator sweep                                                                */
/* -------------------------------------------------------------------------------------------- */

describe('every operator of the closed set renders', () => {
  // One representative application per operator, with arguments of the shape rule 10218 accepts.
  const argumentsFor: Record<string, MathJsonNode[]> = {
    root: [cn('9'), leaf('degree', { children: [cn('2')] })],
    log: [cn('10'), ci('x')],
    minus: [ci('a'), ci('b')],
  };

  it(`all ${OPERATOR_NAMES.length} operators render without error and with the expected form`, () => {
    for (const name of OPERATOR_NAMES) {
      const args = argumentsFor[name] ?? [cn('2'), cn('3')];
      const element = render(mathRoot(apply(op(name), ...args)));
      const names = localNames(element);
      const xml = serialize(element);
      // No operator may render to nothing or to an error marker.
      expect(names.length, name).toBeGreaterThan(1);
      switch (name) {
        case 'divide':
        case 'quotient':
          expect(xml, name).toContain('mfrac');
          break;
        case 'power':
          expect(xml, name).toContain('msup');
          break;
        case 'root':
          expect(xml, name).toContain('mroot');
          break;
        case 'minus':
          expect(xml, name).toContain('−');
          break;
        case 'not':
          expect(xml, name).toContain('¬');
          break;
        default: {
          // Functions print their upright name; the infix operators print their glyph — the
          // document-spelled operator NAME must never appear as math text for the infix ones.
          const text = element.textContent ?? '';
          const infix = [
            'plus',
            'times',
            'and',
            'or',
            'xor',
            'implies',
            'eq',
            'neq',
            'lt',
            'gt',
            'leq',
            'geq',
          ];
          if (infix.includes(name)) {
            expect(text, name).not.toContain(name);
          } else {
            expect(text, name).toContain(name);
          }
          break;
        }
      }
    }
  });

  it('the n-ary and relation operators print their glyphs', () => {
    const glyphs: Array<[string, string]> = [
      ['plus', '+'],
      ['times', '×'],
      ['and', '∧'],
      ['or', '∨'],
      ['xor', '⊕'],
      ['implies', '→'],
      ['eq', '='],
      ['neq', '≠'],
      ['lt', '<'],
      ['gt', '>'],
      ['leq', '≤'],
      ['geq', '≥'],
    ];
    for (const [name, glyph] of glyphs) {
      expect(serialize(render(mathRoot(apply(op(name), ci('a'), ci('b'))))), name).toContain(glyph);
    }
  });

  it('functions print upright names, including the inverse trigonometric family', () => {
    for (const name of [
      'sin',
      'arccosh',
      'exp',
      'ln',
      'factorial',
      'ceiling',
      'min',
      'rem',
    ] as const) {
      const element = render(mathRoot(apply(op(name), cn('2'))));
      const upright = element.querySelector('mi[mathvariant="normal"]');
      expect(upright?.textContent, name).toBe(name);
    }
  });

  it('log typesets its base as a subscript (both the logbase and the L3 two-argument form)', () => {
    const twoArgument = render(mathRoot(apply(op('log'), cn('10'), ci('x'))));
    expect(serialize(twoArgument)).toContain('msub');
    const withLogbase = render(
      mathRoot(apply(op('log'), leaf('logbase', { children: [cn('10')] }), ci('x'))),
    );
    expect(serialize(withLogbase)).toContain('msub');
  });

  it('a malformed application (no operator, or a non-operator first child) still renders', () => {
    expect(() => render(mathRoot(leaf('apply')))).not.toThrow();
    expect(() => render(mathRoot(apply(op('plus'), apply(ci('a'), ci('b')))))).not.toThrow();
  });

  it('a ci operator renders as a function call (the model-defined-function pattern)', () => {
    // The Mukandavire pattern: <apply><ci>Rate_Law_for_reaction</ci>...</apply>.
    const call = render(mathRoot(apply(ci('f'), ci('x'), ci('y'))));
    const callXml = serialize(call);
    expect(callXml).toContain('f');
    expect(callXml).toContain('(');
    expect(callXml).toContain('x');
    expect(callXml).toContain('y');
    // The name renders upright (it is a function name, not an identifier operand).
    const uprightNames = [...call.querySelectorAll('mi[mathvariant="normal"]')].map(
      (mi) => mi.textContent,
    );
    expect(uprightNames).toContain('f');
    // In name mode the function's name is the object's name.
    const named = render(mathRoot(apply(ci('Rate_Law', 'the rate law'), ci('x'))), 'name');
    expect(named.textContent).toContain('the rate law');
  });

  it('a csymbol operator applies to its arguments (rateOf(x), delay(t))', () => {
    const rateOf = render(
      mathRoot(
        apply(leaf('csymbol', { csymbol: 'rateOf', csymbolUrl: CSYMBOL_URLS.rateOf }), ci('x')),
      ),
    );
    const xml = serialize(rateOf);
    expect(xml).toContain('rateOf');
    expect(xml).toContain('(');
    expect(xml).toContain(CSYMBOL_CLASS);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The structural constructs the spec names                                                     */
/* -------------------------------------------------------------------------------------------- */

describe('the constructs of spec section 8 F-MATH', () => {
  it('divide renders as a fraction', () => {
    const xml = serialize(render(mathRoot(apply(op('divide'), cn('1'), cn('2')))));
    expect(xml).toContain('<mfrac');
    expect(xml).toContain('<mn>1</mn>');
    expect(xml).toContain('<mn>2</mn>');
  });

  it('power renders as a superscript', () => {
    const xml = serialize(render(mathRoot(apply(op('power'), ci('x'), cn('2')))));
    expect(xml).toContain('<msup');
  });

  it('root renders as msqrt without a degree and mroot with one', () => {
    expect(serialize(render(mathRoot(apply(op('root'), ci('x')))))).toContain('<msqrt');
    const withDegree = render(
      mathRoot(apply(op('root'), ci('x'), leaf('degree', { children: [cn('3')] }))),
    );
    expect(serialize(withDegree)).toContain('<mroot');
  });

  it('piecewise renders as a cases construct', () => {
    const tree = mathRoot(
      apply(
        op('piecewise'),
        leaf('piece', {
          children: [apply(op('plus'), ci('a'), cn('1')), apply(op('gt'), ci('x'), cn('0'))],
        }),
        leaf('otherwise', { children: [cn('0')] }),
      ),
    );
    const element = render(tree);
    const xml = serialize(element);
    expect(xml).toContain('<mtable');
    expect(xml).toContain('columnalign="left left"');
    // Two rows: the piece and the otherwise default.
    expect(element.querySelectorAll('mtr').length).toBe(2);
    // The brace, and the condition in the second column.
    expect(xml).toContain('{');
    expect(element.querySelectorAll('mtd').length).toBe(4);
    expect(element.querySelectorAll('mtd')[1]?.textContent).toContain('>');
  });

  it('the six constants render as upright named numbers', () => {
    const expected: Array<[string, string]> = [
      ['pi', 'π'],
      ['exponentiale', 'e'],
      ['true', 'true'],
      ['false', 'false'],
      ['notanumber', 'NaN'],
      ['infinity', '∞'],
    ];
    for (const [kind, text] of expected) {
      const element = render(mathRoot(leaf(kind)));
      const mi = element.querySelector('mi');
      expect(mi?.textContent, kind).toBe(text);
      expect(mi?.getAttribute('mathvariant'), kind).toBe('normal');
    }
  });

  it('a cn with units renders in the L3 style: the number, then the unit', () => {
    const element = render(mathRoot(cn('3', { cnUnits: 'mole' })));
    const xml = serialize(element);
    expect(xml).toContain('<mn>3</mn>');
    expect(xml).toContain('mole');
    expect(xml.indexOf('<mn>3</mn>')).toBeLessThan(xml.indexOf('mole'));
  });

  it('csymbols render distinctly (t, N_A) and carry the styling class', () => {
    const time = render(
      mathRoot(leaf('csymbol', { csymbol: 'time', csymbolUrl: CSYMBOL_URLS.time })),
    );
    expect(time.textContent).toBe('t');
    const avogadro = render(
      mathRoot(leaf('csymbol', { csymbol: 'avogadro', csymbolUrl: CSYMBOL_URLS.avogadro })),
    );
    expect(serialize(avogadro)).toContain('<msub');
    expect(avogadro.textContent).toBe('NA');
    for (const url of Object.values(CSYMBOL_URLS)) {
      const element = render(mathRoot(leaf('csymbol', { csymbolUrl: url })));
      const marked = element.querySelector(`.${CSYMBOL_CLASS}`);
      expect(marked, url).not.toBeNull();
      expect(marked?.getAttribute('data-csymbol-url')).toBe(url);
    }
    // A csymbol with a URL outside the four SBML symbols still renders (upright, still marked).
    const other = render(
      mathRoot(leaf('csymbol', { csymbol: 'frob', csymbolUrl: 'http://example.org/frob' })),
    );
    expect(other.textContent).toBe('frob');
    expect(other.querySelector(`.${CSYMBOL_CLASS}`)).not.toBeNull();
  });

  it('the structural kinds outside their dedicated contexts render through the fallback', () => {
    // lambda with a bvar, a bare degree/logbase/sep/piece/otherwise: none may throw, all keep
    // their children visible.
    const lambda = leaf('lambda', {
      children: [leaf('bvar', { children: [ci('x')] }), apply(op('times'), ci('x'), cn('2'))],
    });
    expect(serialize(render(mathRoot(lambda)))).toContain('x');
    for (const kind of ['degree', 'logbase', 'sep', 'piece', 'otherwise']) {
      expect(() => render(mathRoot(leaf(kind, { children: [cn('1')] })))).not.toThrow();
    }
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Identifiers: the label-mode setting                                                          */
/* -------------------------------------------------------------------------------------------- */

describe('identifier labels follow the user setting', () => {
  const tree = mathRoot(apply(op('times'), ci('glucose', 'D-Glucose'), ci('atp')));

  it('name mode shows the object name when there is one, and the id otherwise', () => {
    const xml = serialize(render(tree, 'name'));
    expect(xml).toContain('D-Glucose');
    // `atp` has no name: the id stands in.
    expect(xml).toContain('atp');
  });

  it('id mode always shows the id', () => {
    const xml = serialize(render(tree, 'id'));
    expect(xml).not.toContain('D-Glucose');
    expect(xml).toContain('glucose');
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Precedence and the presentation parentheses                                                  */
/* -------------------------------------------------------------------------------------------- */

describe('the presentation parentheses', () => {
  it('a tighter operand inside a looser one needs no parentheses', () => {
    // a + (b × c): the multiplication is self-explanatory inside the sum.
    const xml = serialize(
      render(mathRoot(apply(op('plus'), ci('a'), apply(op('times'), ci('b'), ci('c'))))),
    );
    expect(xml).not.toContain('(');
  });

  it('a looser operand inside a tighter one is parenthesised', () => {
    // (a + b) × c.
    const xml = serialize(
      render(mathRoot(apply(op('times'), apply(op('plus'), ci('a'), ci('b')), ci('c')))),
    );
    expect(xml).toContain('(');
    expect(xml).toContain(')');
  });

  it('subtraction keeps the right operand parenthesised at equal precedence', () => {
    // a − (b − c) is not a − b − c.
    const xml = serialize(
      render(mathRoot(apply(op('minus'), ci('a'), apply(op('minus'), ci('b'), ci('c'))))),
    );
    expect(xml).toContain('(');
  });

  it('a relation inside an addition is parenthesised, an addition inside a relation is not', () => {
    const relationInSum = serialize(
      render(mathRoot(apply(op('plus'), apply(op('eq'), ci('a'), ci('b')), ci('c')))),
    );
    expect(relationInSum).toContain('(');
    const sumInRelation = serialize(
      render(mathRoot(apply(op('eq'), apply(op('plus'), ci('a'), ci('b')), ci('c')))),
    );
    expect(sumInRelation).not.toContain('(');
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Injection safety (spec section 10.3; the advisor's condition)                                */
/* -------------------------------------------------------------------------------------------- */

describe('the renderer is injection-free by construction', () => {
  const hostile = '<script>alert(1)</script>';
  const imgPayload = '"><img src=x onerror=alert(1)>';
  const entityLike = '&lt;not-an-entity&gt; &amp; "quoted" \'single\'';

  it('ci names, cn values, units and labels never become markup', () => {
    const tree = mathRoot(
      apply(
        op('times'),
        ci(hostile, hostile),
        cn(imgPayload, { cnUnits: entityLike, cnType: 'double' }),
      ),
    );
    const element = render(tree, 'name');
    const xml = serialize(element);
    // No executable or injectable markup: the hostile strings exist only as escaped TEXT.
    expect(element.querySelectorAll('script, img, iframe, object, embed').length).toBe(0);
    expect(xml).not.toContain('<script');
    expect(xml).not.toContain('<img');
    for (const node of element.querySelectorAll('*')) {
      for (const name of node.getAttributeNames()) {
        expect(name.toLowerCase(), `attribute ${name}`).not.toMatch(/^on/);
      }
    }
    // The text survives, escaped: the payload is visible as data, never as markup.
    expect(element.textContent).toContain(hostile);
    expect(element.textContent).toContain(imgPayload);
    expect(element.textContent).toContain(entityLike);
    // The MathML namespace is the one element namespace in the output.
    for (const node of element.querySelectorAll('*')) {
      expect(node.namespaceURI).toBe(MATHML_NAMESPACE);
    }
  });

  it('a rendered formula inserted into a document carries no event-handler attributes', () => {
    const container = document.createElement('div');
    container.append(render(mathRoot(apply(op('plus'), ci(hostile), cn('1')))));
    const html = container.innerHTML;
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/\son\w+=/);
  });
});
