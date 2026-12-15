/**
 * The raw-XML gutter markers of the validation panel (workbench spec, section 8 F-VALIDATE:
 * "a gutter marker in the raw XML view"; task C2).
 *
 * **The limitation, stated plainly** (SPEC §6.4 and `docs/API-FINDINGS.md` finding 15): the
 * library's elements carry no source line or column, so a marker cannot point at the line the
 * element sat on in the user's original file. What this module does instead is honest and
 * checkable: it takes the library's **re-serialisation** of an element's subtree
 * (`XmlElement.toXmlString()`, what `read.rawXml` answers) and marks the lines of THAT text —
 * the lines on which the start tags of the issue's elements appear. The UI says so next to the
 * markers, and `docs/ARCHITECTURE.md` records the limitation.
 *
 * The path convention matches the binding's `XmlElement.path()` (recorded in API-FINDINGS C0-1):
 * the root segment carries no index and every other segment carries its index among ALL of its
 * sibling elements (`sbml/model[0]/listOfSpecies[5]/species[0]`). The scanner below rebuilds
 * those paths from the serialised text, so an issue's absolute structural path can be matched
 * against the line of its element's start tag.
 *
 * The scanner is deliberately small: the input is machine-generated, well-formed XML (the
 * library's own serialisation), so it handles comments, CDATA, processing instructions, doctypes
 * and quoted attribute values (which may contain `>`), and it treats anything it cannot parse as
 * ignorable text rather than failing. It is a pure function and is unit-tested both against
 * hand-written text and against real serialisations of the bundled fixtures.
 */

/** One marker: an issue whose element's start tag opens on `line`. */
export interface IssueLineMark {
  /** The 1-based line of the element's start tag in the serialised text. */
  line: number;
  severity: string;
  rule: string;
}

/** The issue fields the scanner needs — the protocol's `Issue` satisfies this structurally
 *  (its element handle carries the structural path). */
export interface IssueLineSource {
  element: { path: string };
  severity: string;
  rule: string;
}

/** One open element while scanning: its name, the number of element children opened so far
 *  (the sibling index its next child will get), and its structural path. */
interface Frame {
  childCount: number;
  path: string;
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') {
      count += 1;
    }
  }
  return count;
}

/** The index of the `>` that ends the tag starting at `start`, skipping `>` inside quoted
 *  attribute values. `-1` when the tag is never closed. */
function findTagEnd(xml: string, start: number): number {
  let quote: string | null = null;
  for (let i = start + 1; i < xml.length; i += 1) {
    const char = xml[i];
    if (quote !== null) {
      if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '>') {
      return i;
    }
  }
  return -1;
}

/** Skips a bracketed/declaration construct (`<!--…-->`, `<![CDATA[…]]>`, `<?…?>`, `<!…>`)
 *  starting at `start`, answering the index just past it (or the text end). */
function skipConstruct(xml: string, start: number): number {
  const terminators: Array<[string, string]> = [
    ['<!--', '-->'],
    ['<![CDATA[', ']]>'],
    ['<?', '?>'],
    ['<!', '>'],
  ];
  for (const [open, close] of terminators) {
    if (xml.startsWith(open, start)) {
      const end = xml.indexOf(close, start + open.length);
      return end === -1 ? xml.length : end + close.length;
    }
  }
  return start + 1;
}

/**
 * Maps the issues whose element sits at `rootPath` or inside its subtree onto the lines of the
 * serialised text of that subtree. `issues` may be the full issue list — issues outside the
 * subtree are ignored. Multiple issues on one element produce one mark each (the UI stacks the
 * icons); the marks come back sorted by line.
 */
export function markIssueLines(
  xml: string,
  rootPath: string,
  issues: ReadonlyArray<IssueLineSource>,
): IssueLineMark[] {
  // Only the issues inside the subtree can have a line here; index them by absolute path.
  const wanted = new Map<string, IssueLineSource[]>();
  for (const issue of issues) {
    const path = issue.element.path;
    if (path === rootPath || path.startsWith(`${rootPath}/`)) {
      const bucket = wanted.get(path);
      if (bucket === undefined) {
        wanted.set(path, [issue]);
      } else {
        bucket.push(issue);
      }
    }
  }
  const marks: IssueLineMark[] = [];
  if (wanted.size === 0) {
    return marks;
  }

  const stack: Frame[] = [];
  let line = 1;
  let i = 0;
  while (i < xml.length) {
    const char = xml[i];
    if (char === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (char !== '<') {
      i += 1;
      continue;
    }
    if (
      xml.startsWith('<!--', i) ||
      xml.startsWith('<![CDATA[', i) ||
      xml.startsWith('<?', i) ||
      xml.startsWith('<!', i)
    ) {
      const stop = skipConstruct(xml, i);
      line += countNewlines(xml.slice(i, stop));
      i = stop;
      continue;
    }
    if (xml.startsWith('</', i)) {
      const end = xml.indexOf('>', i);
      const stop = end === -1 ? xml.length : end + 1;
      // Well-formed input pops exactly one frame; be forgiving about anything else.
      if (stack.length > 0) {
        stack.pop();
      }
      i = stop;
      continue;
    }
    // A start tag: compute its structural path, then either push a frame or stay put.
    const startLine = line;
    const tagEnd = findTagEnd(xml, i);
    if (tagEnd === -1) {
      break; // an unclosed tag: nothing well-formed follows it
    }
    const tagBody = xml.slice(i + 1, tagEnd);
    const selfClosing = tagBody.endsWith('/');
    const nameMatch = /^[^\s/>]+/.exec(tagBody);
    const rawName = nameMatch === null ? '' : nameMatch[0];
    // The binding's structural paths are built from LOCAL names (`rdf:RDF` → `RDF`), so the
    // scanner strips the prefix the same way (the LAST colon: `a:b:c` → `c`).
    const name = rawName.includes(':')
      ? (rawName.slice(rawName.lastIndexOf(':') + 1) as string)
      : rawName;
    const parent = stack[stack.length - 1];
    // The path of THIS element: the subtree root is `rootPath` itself; every other element is
    // `parentPath/name[siblingIndex]`, the index counting all sibling elements opened so far.
    const index = parent === undefined ? -1 : parent.childCount;
    if (parent !== undefined) {
      parent.childCount += 1;
    }
    const path = parent === undefined ? rootPath : `${parent.path}/${name}[${index}]`;
    const hits = wanted.get(path);
    if (hits !== undefined) {
      for (const hit of hits) {
        marks.push({ line: startLine, severity: hit.severity, rule: hit.rule });
      }
    }
    if (!selfClosing) {
      stack.push({ childCount: 0, path });
    }
    i = tagEnd + 1;
  }
  marks.sort((a, b) => a.line - b.line);
  return marks;
}
