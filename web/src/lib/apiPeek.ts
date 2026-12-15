/**
 * The API peek snippet generator (task C9 part 2, workbench spec section 8 F-SHOWCASE: "API peek:
 * in the inspector, a small '</>' toggle shows how to obtain the selected value with the library:
 * a Rust snippet … and the JS binding call. **Generate the snippet from the manifest and the
 * path; do not hand-write snippets.**").
 *
 * Everything the generator emits is derived at runtime from two inputs:
 *
 *  - the section 5.5 manifest (`read.manifest`): the class of the element, its lists (`name`,
 *    `js`, `itemClass`), its children (`name`, `class`) and its attributes (`name`, `js`,
 *    `required`) — the same manifest the tables and the inspector form are generated from;
 *  - the object's structural path (`read.object`'s `path`, section 4.4): the chain of containers
 *    and items from the document root to the selected element. The binding's `path()` emits LOCAL
 *    tag names (`localNameOf` strips a prefix anyway, so a qualified segment — the form the C6
 *    parser extension accepts — resolves the same).
 *
 * The name mappings are the binding layer's own contract (`biodivine-lib-sbml-wasm-sys`'s
 * `BINDINGS.md`, rules 1–2), verified mechanically by `web/tests/apiPeek.test.ts` against the
 * built `.d.ts` and against the library's own sources (the golden strings cite them):
 *
 *  - a list's JS getter is `get` + the manifest's `lists[].js` capitalised + `List`
 *    (`species` → `getSpeciesList`, `unitDefinitions` → `getUnitDefinitionsList`,
 *    `qualSpecies` → `getQualSpeciesList`); its Rust accessor is the same `js` name in
 *    snake_case (`qual_species`, `unit_definitions`) on the parent class;
 *  - a child's JS getter is `get` + the child name capitalised (`kineticLaw` → `getKineticLaw`);
 *    its Rust accessor is the snake_case name;
 *  - an attribute's JS getter is `get` + the attribute's `js` name capitalised
 *    (`lib/manifest.ts`'s `getterNameFor`; `initialAmount` → `getInitialAmount`); its Rust
 *    accessor is the snake_case XML name (`initial_amount`).
 *
 * List ITEM access uses the checked forms (`XmlList::get_checked`, which answers `Option`) —
 * the snippets never teach a panic. An attribute read uses `get()` (the documented read:
 * `Option<T>` for an optional property, `T` for a required one) with the honest caveat in the
 * notes (`get_checked()` answers `Result` when the value might be malformed).
 *
 * Limits, stated honestly in the result's `notes`:
 *
 *  - the chain addresses a list by NAME — a parent carrying the same `listOf*` name more than
 *    once (a reaction's repeated `listOfChangedMaths`, say) is addressed at its first container;
 *  - an attribute declared only by a PACKAGE SUBTYPE class of the element (an `fbc` attribute on
 *    `<species>`, whose list item class is the core `Species`) needs the library's checked
 *    downcast in Rust — the snippet emits it — and has NO thin-binding form: the bindings expose
 *    `upcast()` but not a downcast (an API finding; the raw attribute text through the generic
 *    element wrapper is the JS-side answer);
 *  - a segment the manifest does not declare on the tracked class stops the chain with a note
 *    instead of guessing.
 */

import { parsePath } from './structuralPath';
import {
  buildClassIndex,
  classesForElement,
  getterNameFor,
  type ClassIndex,
  type ManifestChild,
  type ManifestClass,
  type ManifestList,
} from './manifest';

/** A list container the chain is standing on, waiting for its item segment. */
interface PendingList {
  listName: string;
  js: string;
  itemClass: string;
}

/** One API-peek generation request: the manifest, the selected object's identity and path, and
 *  the attribute whose value the snippets read (null: the object-level snippets only). */
export interface ApiPeekRequest {
  manifest: readonly ManifestClass[];
  /** The element's local name (`read.object`'s `kind`). */
  kind: string;
  /** The object's structural path (`read.object`'s `path`). */
  path: string;
  /** The XML attribute name whose value to read, or null for the object itself. */
  attributeName: string | null;
}

/** The generated snippets. `rust`/`js` are complete source blocks; `notes` are the honest
 *  caveats (what the chain could not express, what the read can throw). `complete` says whether
 *  the chain actually reached the object. */
export interface ApiPeekResult {
  rust: string;
  js: string;
  notes: string[];
  complete: boolean;
  /** The class the chain's final object has in the manifest (null when the chain stopped early). */
  finalClass: string | null;
}

/** camelCase → snake_case (`initialAmount` → `initial_amount`, `sboTerm` → `sbo_term`,
 *  `hasOnlySubstanceUnits` → `has_only_substance_units`). SBML attribute names are plain
 *  camelCase — no acronym runs — so the single boundary rule is exact for them. */
export function toSnakeCase(camel: string): string {
  return camel.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** The JS getter a generated wrapper class exposes for a LIST member: `get` + the manifest's
 *  `lists[].js` capitalised + `List` (`species` → `getSpeciesList`, `qualSpecies` →
 *  `getQualSpeciesList`, `localParameters` → `getLocalParametersList`). The contract is the
 *  sys crate's list macro (`src/list.rs` + the `get<Js>List` getters of the generated classes;
 *  BINDINGS.md rule 2: "A list becomes a `FooList` class"). Distinct from an ATTRIBUTE's
 *  `getterNameFor` (`get` + capitalised `js`, no suffix). */
export function listGetterNameFor(jsName: string): string {
  return `get${jsName.charAt(0).toUpperCase()}${jsName.slice(1)}List`;
}

/** The local name of a possibly-qualified segment (`qual:transition` → `transition`). */
function localNameOf(name: string): string {
  const colon = name.indexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

function findClassByElementName(
  manifest: readonly ManifestClass[],
  elementName: string,
): ManifestClass | undefined {
  return manifest.find((clazz) => clazz.element.name === elementName);
}

/** Generates the snippets. Never throws: a malformed path or a gap in the manifest answers an
 *  honest partial result with notes. */
export function generateApiPeek(request: ApiPeekRequest): ApiPeekResult {
  const { manifest, kind, path, attributeName } = request;
  const notes: string[] = [];
  const rustLines: string[] = [];
  const jsLines: string[] = [];

  // The headers (the shapes the worker's session and the binding layer's contract use).
  rustLines.push(`let doc = Sbml::read_str(text)?; // the open document`);
  jsLines.push(`const doc = SbmlDocument.read(text); // the open document`);

  let segments;
  try {
    segments = parsePath(path);
  } catch (error) {
    return {
      rust: rustLines.join('\n'),
      js: jsLines.join('\n'),
      notes: [
        `the structural path could not be parsed (${String(error)}); the snippets stop at the document.`,
      ],
      complete: false,
      finalClass: null,
    };
  }

  const classIndex: ClassIndex = buildClassIndex(manifest);
  /** The manifest class the chain currently sits on. */
  let currentClass: ManifestClass | null = null;
  /** The variable name of the current object in each language. */
  let rustVar = 'doc';
  let jsVar = 'doc';
  /** The used variable names, for de-duplication. */
  const usedNames = new Set<string>();
  let complete = true;

  /** A fresh variable name for a segment, de-duplicated. */
  const varName = (segmentName: string): string => {
    const base = localNameOf(segmentName);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let counter = 2;
    while (usedNames.has(`${base}_${counter}`)) {
      counter += 1;
    }
    usedNames.add(`${base}_${counter}`);
    return `${base}_${counter}`;
  };

  let pendingList: PendingList | null = null;

  for (let i = 1; i < segments.length; i += 1) {
    const segment = segments[i];
    if (segment === undefined) {
      continue; // unreachable; keeps the index access honest
    }
    const name = localNameOf(segment.name);
    const index = segment.index;

    if (pendingList !== null) {
      // This segment is the ITEM of the pending list container. (`pendingList` is captured: the
      // narrowing does not survive the closure below, and the variable is reassigned later.)
      const list: PendingList = pendingList;
      const itemClass: ManifestClass | undefined = manifest.find(
        (clazz) => clazz['class'] === list.itemClass,
      );
      if (itemClass === undefined) {
        complete = false;
        notes.push(
          `the manifest has no class "${list.itemClass}" (the item class of ${list.listName}); the chain stops before the item.`,
        );
        break;
      }
      const variable = varName(segment.name);
      rustLines.push(
        `let ${variable} = ${rustVar}`,
        `    .${toSnakeCase(list.js)}()`,
        `    .get()`,
        `    .expect("the ${rustVar} has a ${list.listName}");`,
        `let ${variable} = ${variable}`,
        `    .get_checked(${index ?? 0})`,
        `    .expect("the list has an item at index ${index ?? 0}"); // ${itemClass['class']}`,
      );
      jsLines.push(
        `const ${variable} = ${jsVar}?.${listGetterNameFor(list.js)}()?.get(${index ?? 0}); // ${itemClass['class']}`,
      );
      rustVar = variable;
      jsVar = variable;
      currentClass = itemClass;
      pendingList = null;
      continue;
    }

    if (currentClass === null && name === 'model') {
      // The object model's door (the library's `Sbml::model`, an object-model child).
      const variable = varName('model');
      rustLines.push(
        `let ${variable} = ${rustVar}.model().get().expect("the document has a <model>"); // Model`,
      );
      jsLines.push(`const ${variable} = ${jsVar}.model(); // Model | null`);
      rustVar = variable;
      jsVar = variable;
      currentClass = findClassByElementName(manifest, 'model') ?? null;
      if (currentClass === null) {
        complete = false;
        notes.push('the manifest has no Model class; the chain cannot continue.');
      }
      continue;
    }

    if (name.startsWith('listOf') && currentClass !== null) {
      const listEntry: ManifestList | undefined = currentClass.lists?.find(
        (entry) => entry.name === name,
      );
      if (listEntry === undefined) {
        complete = false;
        notes.push(
          `the manifest declares no list "${name}" on ${currentClass['class']}; the chain stops here.`,
        );
        break;
      }
      pendingList = {
        listName: listEntry.name,
        js: listEntry.js,
        itemClass: listEntry.itemClass,
      };
      if ((listEntry.package ?? 'core') !== 'core') {
        notes.push(
          `${listEntry.name} belongs to the ${listEntry.package} package — reading it requires a document that DECLARES that package.`,
        );
      }
      continue;
    }

    if (currentClass !== null) {
      const child: ManifestChild | undefined = currentClass.children?.find(
        (entry) => entry.name === name,
      );
      if (child === undefined) {
        complete = false;
        notes.push(
          `the manifest declares no child "${name}" on ${currentClass['class']}; the chain stops here.`,
        );
        break;
      }
      const variable = varName(segment.name);
      const childClass: ManifestClass | undefined = manifest.find(
        (clazz) => clazz['class'] === child.class,
      );
      rustLines.push(
        `let ${variable} = ${rustVar}`,
        `    .${toSnakeCase(child.name)}()`,
        `    .get()`,
        `    .expect("the ${rustVar} has a ${child.name}"); // ${child.class}`,
      );
      jsLines.push(
        `const ${variable} = ${jsVar}?.${getterNameFor(child.name)}(); // ${child.class} | undefined`,
      );
      rustVar = variable;
      jsVar = variable;
      currentClass = childClass ?? null;
      if (child.class === 'XmlElement') {
        notes.push(
          `${child.name} is a generic element (the manifest types no class for it): read its content through the element wrapper or the raw XML view.`,
        );
      }
      continue;
    }

    // A segment before any class is tracked (and not `model`): the path does not start where the
    // generator expects.
    complete = false;
    notes.push(
      `the segment "${name}" does not follow the document → model structure; the chain stops.`,
    );
    break;
  }

  if (pendingList !== null) {
    complete = false;
    notes.push(
      `the path ends at the list container ${pendingList.listName}; objects are its items.`,
    );
  }

  // The attribute read.
  let finalClass: string | null = currentClass?.['class'] ?? null;
  if (attributeName !== null && currentClass !== null) {
    const declaring = findDeclaringClass(classIndex, kind, attributeName);
    if (declaring === undefined) {
      notes.push(
        `the manifest declares no attribute "${attributeName}" on any class for <${kind}> — it is not a typed member; read it as raw text through the generic element wrapper (element.attribute("${attributeName}")).`,
      );
    } else if (declaring['class'] === currentClass['class']) {
      emitAttributeRead(rustLines, jsLines, declaring, attributeName, rustVar, jsVar, notes);
    } else if (sameTag(declaring, currentClass)) {
      // The attribute belongs to a PACKAGE SUBTYPE of the element (an `fbc` attribute on a core
      // `<species>`, whose list item class is the core class). Rust: the library's checked
      // downcast. JS: the thin bindings expose no downcast — the honest note (API finding).
      const downcastVar = `${rustVar}As${declaring['class']}`;
      rustLines.push(
        `let ${downcastVar} = ${rustVar}`,
        `    .try_downcast::<${declaring['class']}>()`,
        `    .expect("the element is a ${declaring['class']}");`,
      );
      emitAttributeRead(rustLines, jsLines, declaring, attributeName, downcastVar, null, notes);
      notes.push(
        `"${attributeName}" is declared by the package class ${declaring['class']} (package ${declaring.package}), not by the core ${currentClass['class']} the list hands out: the Rust read needs the library's checked downcast (import ${declaring['class']} from the library's module for it; the trait is xml::XmlSupertype); the thin bindings expose upcast() but no downcast — on the JS side, read the raw attribute text through the generic element wrapper.`,
      );
      finalClass = declaring['class'];
    } else {
      notes.push(
        `the attribute "${attributeName}" is declared by ${declaring['class']}, which is not the class of this element (${currentClass['class']}); no snippet is generated for it.`,
      );
    }
  } else if (attributeName !== null) {
    notes.push('the chain did not reach the object; no attribute read is generated.');
  }

  if (attributeName === null) {
    notes.push('select an attribute above to generate the read of its value.');
  }

  return {
    rust: rustLines.join('\n'),
    js: jsLines.join('\n'),
    notes,
    complete,
    finalClass,
  };
}

/** The class declaring `attributeName` for elements of `kind` — core first (a core class's
 *  accessor reads the same document attribute as a package class's declaration of it). */
function findDeclaringClass(
  classIndex: ClassIndex,
  kind: string,
  attributeName: string,
): ManifestClass | undefined {
  for (const clazz of classesForElement(classIndex, kind)) {
    if (clazz.attributes.some((attribute) => attribute.name === attributeName)) {
      return clazz;
    }
  }
  return undefined;
}

/** True when two manifest classes declare the SAME element tag (a subtype shares its tag). */
function sameTag(a: ManifestClass, b: ManifestClass): boolean {
  const namesA = new Set([a.element.name, ...(a.element.names ?? [])]);
  return namesA.has(b.element.name);
}

/** Emits one attribute read into both snippet blocks. `jsVar === null` emits no JS line (the
 *  bindings have no form for it — the caller adds the honest note). */
function emitAttributeRead(
  rustLines: string[],
  jsLines: string[],
  declaringClass: ManifestClass,
  attributeName: string,
  rustVar: string,
  jsVar: string | null,
  notes: string[],
): void {
  const attribute = declaringClass.attributes.find((entry) => entry.name === attributeName);
  if (attribute === undefined) {
    return; // unreachable: findDeclaringClass found it
  }
  const rustAccessor = toSnakeCase(attribute.name);
  const optional = !attribute.required;
  rustLines.push(
    `let value = ${rustVar}.${rustAccessor}().get(); // ${
      optional ? 'the value, or None when the attribute is absent' : 'the value'
    }`,
  );
  if (jsVar !== null) {
    jsLines.push(
      `const value = ${jsVar}.${getterNameFor(attribute.js)}(); // ${
        optional ? 'the value, or undefined' : 'the value'
      }`,
    );
  }
  notes.push(
    optional
      ? 'an optional property: get() answers the value or None/undefined when the attribute is absent; get_checked() answers a Result when the stored text might be malformed (the inspector shows malformed values raw, with the parse error).'
      : "a required property: get() answers the value and PANICS with the library's diagnostic when it is absent or malformed — use get_checked() for the Result form.",
  );
}
