//! The app-specific edit helpers of the workbench (workbench spec, sections 4.3, 4.4 and 8
//! F-EDIT; decision D22 in `docs/DECISIONS.md`).
//!
//! The thin binding layer deliberately defers every typed constructor and the object-graph
//! mutations (create, remove, duplicate, move) to the editing work; this crate brings its own
//! Rust, written on the typed library API and the XML DOM it is built on, exactly as spec section
//! 4.4 allows ("add bulk helpers to `wasm/src/lib.rs` in the workbench ... and list them in
//! `docs/ARCHITECTURE.md`").
//!
//! **The transport is text.** Every helper takes the document's XML text plus one edit request
//! and answers the new XML text; the worker re-parses the answer and pushes it onto the snapshot
//! history (spec section 4.6), which re-parses on every undo anyway. One request is one
//! transaction: a `create` that carries a reaction with two reactants applies the whole subtree
//! in a single call, so the multi-step edit is one history entry.
//!
//! The helpers never panic: every failure is an `EditError` with a kind the worker maps onto the
//! protocol's error kinds (`notFound`, `valueError`, `invalidRequest`, `internal`).

use std::collections::HashSet;

use biodivine_lib_sbml::math::infix;
use biodivine_lib_sbml::math::Math;
use biodivine_lib_sbml::xml::{XmlElement, XmlWrapper};
use biodivine_lib_sbml::Sbml;
use biodivine_lib_xml_dom::{Namespace, QualifiedName};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

/* -------------------------------------------------------------------------------------------- */
/* Errors                                                                                         */
/* -------------------------------------------------------------------------------------------- */

/** The failure kinds of an edit, spelled as the protocol's worker-error kinds (the worker maps
 *  them in `rethrowEditError`). */
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EditErrorKind {
    NotFound,
    InvalidRequest,
    ValueError,
    Internal,
}

impl EditErrorKind {
    fn as_str(self) -> &'static str {
        match self {
            EditErrorKind::NotFound => "notFound",
            EditErrorKind::InvalidRequest => "invalidRequest",
            EditErrorKind::ValueError => "valueError",
            EditErrorKind::Internal => "internal",
        }
    }
}

/** One edit failure: a kind plus the message the UI shows. */
#[derive(Debug)]
pub struct EditError {
    pub kind: EditErrorKind,
    pub message: String,
}

impl EditError {
    fn new(kind: EditErrorKind, message: impl Into<String>) -> Self {
        EditError {
            kind,
            message: message.into(),
        }
    }

    fn not_found(message: impl Into<String>) -> Self {
        Self::new(EditErrorKind::NotFound, message)
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self::new(EditErrorKind::InvalidRequest, message)
    }

    fn value(message: impl Into<String>) -> Self {
        Self::new(EditErrorKind::ValueError, message)
    }

    fn internal(message: impl Into<String>) -> Self {
        Self::new(EditErrorKind::Internal, message)
    }
}

impl From<biodivine_lib_xml_dom::XmlError> for EditError {
    fn from(error: biodivine_lib_xml_dom::XmlError) -> Self {
        EditError::internal(format!("the XML DOM refused the operation: {error}"))
    }
}

impl From<EditError> for JsValue {
    fn from(error: EditError) -> Self {
        edit_error_js(&error)
    }
}

/* -------------------------------------------------------------------------------------------- */
/* Value syntax (the same patterns the library's validation layer checks)                         */
/* -------------------------------------------------------------------------------------------- */

/** The SId pattern of the library's validation layer (`src/core/validation`: SId = a letter or
 *  `_`, then letters, digits and `_`). An SId-typed value that does not match is refused here, so
 *  a malformed identifier never enters the document through an edit. */
fn is_sid(value: &str) -> bool {
    let mut chars = value.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    if !first.is_ascii_alphabetic() && first != '_' {
        return false;
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/** The `metaid` pattern: an XML ID, whose character rule is the NCName rule — the same shape as
 *  an SId for the workbench's purposes (the library's `matches_xml_id_pattern` validates the XML
 *  NCName rule, which is this one). */
fn is_xml_id(value: &str) -> bool {
    is_sid(value)
}

/** The `sboTerm` pattern of the library's validation layer: `SBO:` plus exactly seven digits. */
fn is_sbo_term(value: &str) -> bool {
    let Some(rest) = value.strip_prefix("SBO:") else {
        return false;
    };
    rest.len() == 7 && rest.bytes().all(|b| b.is_ascii_digit())
}

/** Validates one value against the syntax the manifest's type names. `None` (the worker did not
 *  recognise the type, or the attribute is a plain string) accepts anything: the repair path has
 *  to be able to write a raw string back. */
fn validate_value(value_type: Option<&str>, value: &str) -> Result<(), EditError> {
    match value_type {
        Some("sid") | Some("SIdRef") | Some("SId") => {
            if is_sid(value) {
                Ok(())
            } else {
                Err(EditError::value(format!(
                    "'{value}' is not a valid SId: an SId starts with a letter or '_' and \
                     continues with letters, digits or '_' (no dots, dashes or colons)."
                )))
            }
        }
        Some("metaid") | Some("MetaId") => {
            if is_xml_id(value) {
                Ok(())
            } else {
                Err(EditError::value(format!(
                    "'{value}' is not a valid metaid: it must be a valid XML name (NCName)."
                )))
            }
        }
        Some("sboterm") | Some("SboTerm") => {
            if is_sbo_term(value) {
                Ok(())
            } else {
                Err(EditError::value(format!(
                    "'{value}' is not a valid SBO term: the form is 'SBO:' plus seven digits."
                )))
            }
        }
        _ => Ok(()),
    }
}

/* -------------------------------------------------------------------------------------------- */
/* Structural paths (the section 4.4 addresses; the same shape the binding layer's `path()`      */
/* writes — every non-root segment is `tagName[index]`, the index among ALL element siblings)    */
/* -------------------------------------------------------------------------------------------- */

/** One parsed path segment: a tag name and, when the segment carries one, the sibling index. */
struct PathSegment {
    name: String,
    index: Option<usize>,
}

fn parse_segment(segment: &str) -> Result<PathSegment, EditError> {
    if let Some(open) = segment.find('[') {
        if !segment.ends_with(']') {
            return Err(EditError::invalid(format!(
                "malformed structural path segment \"{segment}\""
            )));
        }
        let name = &segment[..open];
        let digits = &segment[open + 1..segment.len() - 1];
        let Ok(index) = digits.parse::<usize>() else {
            return Err(EditError::invalid(format!(
                "malformed structural path segment \"{segment}\""
            )));
        };
        if name.is_empty() {
            return Err(EditError::invalid(format!(
                "malformed structural path segment \"{segment}\""
            )));
        }
        Ok(PathSegment {
            name: name.to_string(),
            index: Some(index),
        })
    } else {
        Ok(PathSegment {
            name: segment.to_string(),
            index: None,
        })
    }
}

/** Resolves a structural path from the document root, mirroring the binding layer's `path()`:
 *  the root segment carries no index and must match the root's tag name; every later segment is
 *  `tagName[index]`, the index among the parent's element children. `None` at any step (or a
 *  name mismatch) is a `notFound`. */
fn resolve_path(root: &XmlElement, path: &str) -> Result<XmlElement, EditError> {
    if path.is_empty() {
        return Err(EditError::invalid("a structural path must not be empty"));
    }
    let segments: Vec<PathSegment> = path
        .split('/')
        .map(parse_segment)
        .collect::<Result<Vec<_>, _>>()?;
    let head = &segments[0];
    if head.index.is_some() {
        return Err(EditError::invalid(format!(
            "the root segment of a structural path must not carry an index (\"{}\")",
            head.name
        )));
    }
    if root.tag_name() != head.name {
        return Err(EditError::not_found(format!(
            "the path's root segment \"{}\" does not match the document root \"{}\"",
            head.name,
            root.tag_name()
        )));
    }
    let mut current = root.clone();
    for segment in &segments[1..] {
        let Some(index) = segment.index else {
            return Err(EditError::not_found(format!(
                "the path does not resolve: \"{}\" has no index on segment \"{}\"",
                path, segment.name
            )));
        };
        let child = current
            .child_elements()
            .into_iter()
            .nth(index)
            .ok_or_else(|| {
                EditError::not_found(format!(
                    "the path does not resolve: segment \"{}\" is past the end of its parent's \
                     children",
                    segment.name
                ))
            })?;
        if child.tag_name() != segment.name {
            return Err(EditError::not_found(format!(
                "the path does not resolve: segment \"{}\" names a different element than its \
                 position holds",
                path
            )));
        }
        current = child;
    }
    Ok(current)
}

/** The structural path of one element, in the binding layer's `path()` spelling (the same walk:
 *  up through the parents, `tagName[index]` on every non-root segment). */
fn structural_path(element: &XmlElement) -> String {
    let mut segments: Vec<String> = Vec::new();
    let mut current = Some(element.clone());
    while let Some(element) = current {
        let parent = element.parent();
        match &parent {
            Some(parent) => {
                let index = parent
                    .child_elements()
                    .iter()
                    .position(|sibling| sibling == &element)
                    .unwrap_or(0);
                segments.push(format!("{}[{index}]", element.tag_name()));
            }
            None => segments.push(element.tag_name()),
        }
        current = parent;
    }
    segments.reverse();
    segments.join("/")
}

/* -------------------------------------------------------------------------------------------- */
/* The edit request                                                                              */
/* -------------------------------------------------------------------------------------------- */

/** One `create` tree node: the element to create, optionally inside a named `listOf*` container
 *  under the context element, with its attributes, its text content (a `<ci>1</ci>`, say) and its
 *  own children. */
struct CreateItem {
    list_name: Option<String>,
    kind: String,
    namespace_uri: Option<String>,
    initial: Vec<(String, String)>,
    text: Option<String>,
    items: Vec<CreateItem>,
}

fn string_field(value: &Value, field: &str) -> Result<String, EditError> {
    match value.get(field) {
        Some(Value::String(text)) => Ok(text.clone()),
        Some(Value::Null) | None => Ok(String::new()),
        Some(other) => Err(EditError::invalid(format!(
            "the edit request's \"{field}\" must be a string, not {}",
            value_kind(other)
        ))),
    }
}

fn optional_string(value: &Value, field: &str) -> Result<Option<String>, EditError> {
    match value.get(field) {
        Some(Value::String(text)) if !text.is_empty() => Ok(Some(text.clone())),
        Some(Value::Null) | None => Ok(None),
        Some(other) => Err(EditError::invalid(format!(
            "the edit request's \"{field}\" must be a string or null, not {}",
            value_kind(other)
        ))),
    }
}

fn value_kind(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "a boolean",
        Value::Number(_) => "a number",
        Value::String(_) => "a string",
        Value::Array(_) => "an array",
        Value::Object(_) => "an object",
    }
}

fn parse_attributes(value: Option<&Value>) -> Result<Vec<(String, String)>, EditError> {
    let Some(Value::Object(map)) = value else {
        return Ok(Vec::new());
    };
    let mut out = Vec::with_capacity(map.len());
    for (name, raw) in map {
        let Value::String(text) = raw else {
            return Err(EditError::invalid(format!(
                "the initial attribute \"{name}\" must be a string (the worker serialises every \
                 value to its document text), not {}",
                value_kind(raw)
            )));
        };
        out.push((name.clone(), text.clone()));
    }
    Ok(out)
}

fn parse_create_item(value: &Value, depth: usize) -> Result<CreateItem, EditError> {
    if depth > 8 {
        return Err(EditError::invalid(
            "the create request nests deeper than 8 levels",
        ));
    }
    let kind = string_field(value, "kind")?;
    if kind.is_empty() {
        return Err(EditError::invalid(
            "the create request's item has no \"kind\"",
        ));
    }
    let items = match value.get("items") {
        Some(Value::Array(array)) => array
            .iter()
            .map(|item| parse_create_item(item, depth + 1))
            .collect::<Result<Vec<_>, _>>()?,
        Some(Value::Null) | None => Vec::new(),
        Some(other) => {
            return Err(EditError::invalid(format!(
                "the create request's \"items\" must be an array, not {}",
                value_kind(other)
            )))
        }
    };
    Ok(CreateItem {
        list_name: optional_string(value, "listName")?,
        kind,
        namespace_uri: optional_string(value, "namespaceUri")?,
        initial: parse_attributes(value.get("initial"))?,
        text: optional_string(value, "text")?,
        items,
    })
}

/** The parsed edit request: one operation, the unit of one transaction (one history entry). */
enum EditRequest {
    SetAttribute {
        path: String,
        name: String,
        value: String,
        value_type: Option<String>,
        ns: Option<String>,
    },
    ClearAttribute {
        path: String,
        name: String,
        ns: Option<String>,
    },
    Create {
        parent_path: Option<String>,
        item: CreateItem,
    },
    Remove {
        path: String,
    },
    Duplicate {
        path: String,
    },
    Move {
        path: String,
        new_index: usize,
    },
    SetMath {
        path: String,
        field: String,
        infix_text: String,
    },
    SetNotes {
        path: String,
        xhtml: String,
    },
    SetAnnotation {
        path: String,
        xml: String,
    },
    AnnotationQualifier {
        path: String,
        action: String,
        namespace_uri: String,
        qualifier: String,
        resource: Option<String>,
    },
    EnablePackage {
        package: String,
        required: Option<bool>,
    },
    SaveLayoutPositions {
        nodes: Vec<LayoutNodePosition>,
    },
}

fn parse_request(value: &Value) -> Result<EditRequest, EditError> {
    let op = string_field(value, "op")?;
    match op.as_str() {
        "setAttribute" => Ok(EditRequest::SetAttribute {
            path: string_field(value, "path")?,
            name: string_field(value, "name")?,
            value: string_field(value, "value")?,
            value_type: optional_string(value, "valueType")?,
            ns: optional_string(value, "ns")?,
        }),
        "clearAttribute" => Ok(EditRequest::ClearAttribute {
            path: string_field(value, "path")?,
            name: string_field(value, "name")?,
            ns: optional_string(value, "ns")?,
        }),
        "create" => {
            // The item may be nested under "item" or carried flat in the request (the worker's
            // protocol message is flat: parentPath, listName, kind, namespaceUri, initial, items).
            let item = match value.get("item") {
                Some(item) => item,
                None => value,
            };
            Ok(EditRequest::Create {
                parent_path: optional_string(value, "parentPath")?,
                item: parse_create_item(item, 0)?,
            })
        }
        "remove" => Ok(EditRequest::Remove {
            path: string_field(value, "path")?,
        }),
        "duplicate" => Ok(EditRequest::Duplicate {
            path: string_field(value, "path")?,
        }),
        "move" => {
            let new_index = match value.get("newIndex") {
                Some(Value::Number(number)) => number
                    .as_u64()
                    .ok_or_else(|| EditError::invalid("\"newIndex\" must not be negative"))?
                    as usize,
                _ => {
                    return Err(EditError::invalid(
                        "the move request's \"newIndex\" must be a number",
                    ))
                }
            };
            Ok(EditRequest::Move {
                path: string_field(value, "path")?,
                new_index,
            })
        }
        "setMath" => Ok(EditRequest::SetMath {
            path: string_field(value, "path")?,
            field: string_field(value, "field")?,
            infix_text: string_field(value, "infixText")?,
        }),
        "setNotes" => Ok(EditRequest::SetNotes {
            path: string_field(value, "path")?,
            xhtml: string_field(value, "xhtml")?,
        }),
        "setAnnotation" => Ok(EditRequest::SetAnnotation {
            path: string_field(value, "path")?,
            xml: string_field(value, "xml")?,
        }),
        "annotationQualifier" => Ok(EditRequest::AnnotationQualifier {
            path: string_field(value, "path")?,
            action: string_field(value, "action")?,
            namespace_uri: string_field(value, "namespaceUri")?,
            qualifier: string_field(value, "qualifier")?,
            resource: optional_string(value, "resource")?,
        }),
        "enablePackage" => {
            let required = match value.get("required") {
                Some(Value::Bool(flag)) => Some(*flag),
                None => None,
                _ => {
                    return Err(EditError::invalid(
                        "the enablePackage request's \"required\" must be a boolean",
                    ))
                }
            };
            Ok(EditRequest::EnablePackage {
                package: string_field(value, "package")?,
                required,
            })
        }
        "saveLayoutPositions" => {
            let Some(Value::Array(entries)) = value.get("nodes") else {
                return Err(EditError::invalid(
                    "the saveLayoutPositions request's \"nodes\" must be an array",
                ));
            };
            let mut nodes: Vec<LayoutNodePosition> = Vec::new();
            for (index, entry) in entries.iter().enumerate() {
                if !entry.is_object() {
                    return Err(EditError::invalid(format!(
                        "saveLayoutPositions: node #{index} is not an object"
                    )));
                }
                let kind = match string_field(entry, "kind")?.as_str() {
                    "species" => LayoutNodeKind::Species,
                    "reaction" => LayoutNodeKind::Reaction,
                    "compartment" => LayoutNodeKind::Compartment,
                    other => {
                        return Err(EditError::invalid(format!(
                            "saveLayoutPositions: node #{index} has the unknown kind \"{other}\" \
                             (the kinds are species, reaction and compartment)"
                        )))
                    }
                };
                let ref_id = string_field(entry, "refId")?;
                if !is_sid(&ref_id) {
                    return Err(EditError::value(format!(
                        "saveLayoutPositions: node #{index} references \"{ref_id}\", which is \
                         not a valid SId"
                    )));
                }
                let coordinate = |field: &str| -> Result<f64, EditError> {
                    match entry.get(field) {
                        Some(Value::Number(number)) => number
                            .as_f64()
                            .filter(|value| value.is_finite())
                            .ok_or_else(|| {
                                EditError::invalid(format!(
                                    "saveLayoutPositions: node #{index}'s \"{field}\" must be a \
                                     finite number"
                                ))
                            }),
                        _ => Err(EditError::invalid(format!(
                            "saveLayoutPositions: node #{index} has no finite number \"{field}\""
                        ))),
                    }
                };
                let position = LayoutNodePosition {
                    kind,
                    ref_id,
                    x: coordinate("x")?,
                    y: coordinate("y")?,
                };
                // A repeated (kind, refId) keeps its LAST entry: the payload is the graph's final
                // positions, and a duplicated node id can only come from a caller bug — the last
                // write wins and nothing is silently dropped.
                match nodes
                    .iter_mut()
                    .find(|node| node.kind == kind && node.ref_id == position.ref_id)
                {
                    Some(existing) => {
                        existing.x = position.x;
                        existing.y = position.y;
                    }
                    None => nodes.push(position),
                }
            }
            if nodes.is_empty() {
                return Err(EditError::invalid(
                    "the saveLayoutPositions request carries no node positions",
                ));
            }
            Ok(EditRequest::SaveLayoutPositions { nodes })
        }
        other => Err(EditError::invalid(format!(
            "unknown edit operation \"{other}\" (the operations are setAttribute, \
             clearAttribute, create, remove, duplicate, move, setMath, setNotes, \
             setAnnotation, annotationQualifier, enablePackage and saveLayoutPositions)"
        ))),
    }
}

/* -------------------------------------------------------------------------------------------- */
/* Element creation and namespace resolution                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Splits a `kind` into its optional prefix and its local name. A `kind` without a prefix keeps
 *  its whole name as the local name. */
fn split_kind(kind: &str) -> (Option<&str>, &str) {
    match kind.find(':') {
        Some(position) => (Some(&kind[..position]), &kind[position + 1..]),
        None => (None, kind),
    }
}

/** Finds the in-scope binding of `uri` under `scope`: the namespace as it is bound there (with
 *  its prefix when the document binds it under one). */
fn namespace_binding_in_scope(
    scope: &biodivine_lib_xml_dom::Element,
    uri: &str,
) -> Option<Namespace> {
    for (_prefix, binding) in scope.namespaces_in_scope() {
        if let Some(binding) = binding {
            if binding.uri() == uri {
                return Some(binding);
            }
        }
    }
    None
}

/** Creates one element with the local name `local` in the namespace `namespace_uri` (when given),
 *  resolving the namespace against the scope of `scope`:
 *
 *  - no URI: an unqualified name, which inherits the default namespace of where it is attached
 *    (the core elements of an SBML document);
 *  - a URI bound in scope under a **prefix**: the name carries that prefix;
 *  - a URI bound in scope as the **default**: the unqualified name inherits it;
 *  - a URI **not** in scope: the element is created unqualified and the URI is declared as its
 *    default namespace on the element itself — the spelling SBML documents use for a fresh
 *    `<math xmlns="http://www.w3.org/1998/Math/MathML">`, and what lets the element's children
 *    (a `<ci>`, say) resolve the same URI without a prefix.
 */
fn create_element(
    scope: &biodivine_lib_xml_dom::Element,
    local: &str,
    namespace_uri: Option<&str>,
) -> Result<biodivine_lib_xml_dom::Element, EditError> {
    let name = QualifiedName::without_namespace(local).map_err(|error| {
        EditError::value(format!("\"{local}\" is not a valid element name: {error}"))
    })?;
    let Some(uri) = namespace_uri else {
        return Ok(scope.document().create_element(name));
    };
    if let Some(binding) = namespace_binding_in_scope(scope, uri) {
        if binding.prefix().is_some() {
            let qualified = QualifiedName::with_namespace(local, &binding).map_err(|error| {
                EditError::value(format!("\"{local}\" is not a valid element name: {error}"))
            })?;
            return Ok(scope.document().create_element(qualified));
        }
        // Bound as the default namespace: the unqualified name inherits it where it is attached.
        return Ok(scope.document().create_element(name));
    }
    let element = scope.document().create_element(name);
    let declared = Namespace::without_prefix(uri).map_err(|error| {
        EditError::internal(format!("the namespace URI is not usable: {error}"))
    })?;
    XmlElement::new(element.clone()).ensure_namespace(&declared);
    Ok(element)
}

/** The `listOf*` container of `list_name` under `parent`, created (with its namespace resolved
 *  like any element's) when the parent does not have it yet. */
fn ensure_list_container(
    parent: &XmlElement,
    list_name: &str,
    namespace_uri: Option<&str>,
) -> Result<XmlElement, EditError> {
    if let Some(existing) = parent
        .child_elements()
        .into_iter()
        .find(|child| child.tag_name() == list_name)
    {
        return Ok(existing);
    }
    let element = create_element(parent.element(), list_name, namespace_uri)?;
    parent.element().node().append_child(element.node());
    Ok(XmlElement::new(element))
}

/** Creates one `create` tree node under `context`: the `listOf*` container when the item names
 *  one, the element itself with its attributes, then its own items, and finally attaches the
 *  element (its children came along inside it). Answers the created element. */
fn create_subtree(context: &XmlElement, item: &CreateItem) -> Result<XmlElement, EditError> {
    let target = match &item.list_name {
        Some(list_name) => {
            ensure_list_container(context, list_name, item.namespace_uri.as_deref())?
        }
        None => context.clone(),
    };
    let (prefix, _) = split_kind(&item.kind);
    // A prefixed kind with no explicit URI: try the prefix's in-scope binding. (The explicit URI
    // wins when both are given; the common path below resolves it like any namespace.)
    if let (Some(prefix_name), None) = (prefix, item.namespace_uri.as_deref()) {
        let bound = target
            .element()
            .namespaces_in_scope()
            .into_iter()
            .find(|(binding_prefix, _)| {
                binding_prefix
                    .as_ref()
                    .is_some_and(|name| name.as_str() == prefix_name)
            })
            .and_then(|(_, binding)| binding);
        match bound {
            Some(binding) => {
                return create_subtree_with(item, &target, Some(binding.uri().to_string()));
            }
            None => {
                return Err(EditError::value(format!(
                    "the namespace of \"{}\" is not declared in this document; enable the \
                     package first (the overview's \"Enable package…\" control)",
                    item.kind
                )));
            }
        }
    }
    create_subtree_with(item, &target, item.namespace_uri.clone())
}

fn create_subtree_with(
    item: &CreateItem,
    target: &XmlElement,
    namespace_uri: Option<String>,
) -> Result<XmlElement, EditError> {
    let (_, local) = split_kind(&item.kind);
    let element = create_element(target.element(), local, namespace_uri.as_deref())?;
    let element = XmlElement::new(element);
    for (name, value) in &item.initial {
        // A qualified initial key (`qual:id`, the create dialog's spelling for a package
        // attribute — task C8) resolves its prefix in the CONTEXT's scope: the new element is not
        // attached yet, and the package's declaration is an ancestor of it. (The rule "a manifest
        // member whose package is not core is written namespaced by the library" is what lets the
        // dialog qualify exactly those keys; recorded in `docs/API-FINDINGS.md`.)
        if name.contains(':') {
            let qualified = attribute_qname(target.element(), name, None)?;
            element
                .element()
                .set_attribute_checked(qualified, value)
                .map_err(|error| {
                    EditError::value(format!("the attribute \"{name}\" was refused: {error}"))
                })?;
        } else {
            set_attribute_raw(&element, name, value)?;
        }
    }
    if let Some(text) = &item.text {
        element.element().set_text_content(text)?;
    }
    for child in &item.items {
        create_subtree(&element, child)?;
    }
    target
        .element()
        .node()
        .append_child(element.element().node());
    Ok(element)
}

/** Sets one unqualified attribute, validating the name. (Namespaced attribute editing — a
 *  `qual:id`, say — is out of this task's scope and answered with an honest refusal; the form
 *  shows those attributes read-only until it lands.) */
fn set_attribute_raw(element: &XmlElement, name: &str, value: &str) -> Result<(), EditError> {
    if name.contains(':') {
        return Err(EditError::value(format!(
            "\"{name}\" is a qualified name; the unqualified setter refuses it (resolve it with \
             `attribute_qname` first)"
        )));
    }
    let qualified = QualifiedName::without_namespace(name).map_err(|error| {
        EditError::value(format!("\"{name}\" is not a valid attribute name: {error}"))
    })?;
    element
        .element()
        .set_attribute_checked(qualified, value)
        .map_err(|error| {
            EditError::value(format!("the attribute \"{name}\" was refused: {error}"))
        })?;
    Ok(())
}

/** Resolves the qualified name of the attribute `name` in the scope of `scope` (task C8: the
 *  namespaced attribute editing the inspector's package attributes need — `fbc:charge`,
 *  `qual:compartment`, ...).
 *
 *  Two spellings, in this order:
 *
 *  - the name is qualified (`prefix:local`): the prefix's in-scope binding carries the namespace;
 *  - an explicit namespace URI (`ns`): the in-scope binding OF that URI carries the namespace
 *    (the inspector passes the `namespaceUri` the raw attribute read reported).
 *
 *  A prefix or URI the document does not bind in scope is an honest refusal — writing the
 *  attribute would create a name the document's validation rules do not recognise. */
fn attribute_qname(
    scope: &biodivine_lib_xml_dom::Element,
    name: &str,
    ns: Option<&str>,
) -> Result<QualifiedName, EditError> {
    if let Some((prefix_name, local)) = name.split_once(':') {
        let binding = scope
            .namespaces_in_scope()
            .into_iter()
            .find_map(|(binding_prefix, binding)| {
                if binding_prefix
                    .as_ref()
                    .is_some_and(|prefix| prefix.as_str() == prefix_name)
                {
                    binding
                } else {
                    None
                }
            })
            .ok_or_else(|| {
                EditError::invalid(format!(
                    "the namespace prefix \"{prefix_name}\" is not declared in this document"
                ))
            })?;
        return QualifiedName::with_namespace(local, &binding).map_err(|error| {
            EditError::value(format!("\"{name}\" is not a valid attribute name: {error}"))
        });
    }
    match ns {
        Some(uri) if !uri.is_empty() => {
            let binding = namespace_binding_in_scope(scope, uri).ok_or_else(|| {
                EditError::invalid(format!(
                    "the namespace \"{uri}\" is not declared in this document"
                ))
            })?;
            QualifiedName::with_namespace(name, &binding).map_err(|error| {
                EditError::value(format!("\"{name}\" is not a valid attribute name: {error}"))
            })
        }
        _ => QualifiedName::without_namespace(name).map_err(|error| {
            EditError::value(format!("\"{name}\" is not a valid attribute name: {error}"))
        }),
    }
}

/* -------------------------------------------------------------------------------------------- */
/* The operations                                                                                */
/* -------------------------------------------------------------------------------------------- */

fn op_set_attribute(
    root: &XmlElement,
    path: &str,
    name: &str,
    value: &str,
    value_type: Option<&str>,
    ns: Option<&str>,
) -> Result<(), EditError> {
    let element = resolve_path(root, path)?;
    validate_value(value_type, value)?;
    let qualified = attribute_qname(element.element(), name, ns)?;
    element
        .element()
        .set_attribute_checked(qualified, value)
        .map_err(|error| {
            EditError::value(format!("the attribute \"{name}\" was refused: {error}"))
        })?;
    Ok(())
}

fn op_clear_attribute(
    root: &XmlElement,
    path: &str,
    name: &str,
    ns: Option<&str>,
) -> Result<(), EditError> {
    let element = resolve_path(root, path)?;
    let qualified = attribute_qname(element.element(), name, ns)?;
    element.element().remove_attribute(&qualified);
    Ok(())
}

fn op_create(
    root: &XmlElement,
    parent_path: Option<&str>,
    item: &CreateItem,
) -> Result<Value, EditError> {
    let parent = match parent_path {
        Some(path) => resolve_path(root, path)?,
        None => {
            // The default parent of an unaddressed `create`: the root for a `<model>` (a document
            // has at most one, and the blank document does not have it yet), the `<model>` for
            // everything else.
            if split_kind(&item.kind).1 == "model" {
                root.clone()
            } else {
                root.child_elements()
                    .into_iter()
                    .find(|child| child.tag_name() == "model")
                    .ok_or_else(|| {
                        EditError::not_found(
                            "the document has no <model> element to create the object in; \
                             address the parent explicitly",
                        )
                    })?
            }
        }
    };
    let created = create_subtree(&parent, item)?;
    Ok(json!({ "kind": "created", "path": structural_path(&created) }))
}

fn op_remove(root: &XmlElement, path: &str) -> Result<(), EditError> {
    let element = resolve_path(root, path)?;
    if element.parent().is_none() {
        return Err(EditError::invalid(
            "the document root cannot be removed; close the document instead",
        ));
    }
    element.element().node().detach();
    Ok(())
}

/** Every `id`/`metaid` value of the document (the uniqueness pool the duplicate renaming avoids
 *  colliding with: SIds are unique inside a model and metaids across the document, so the pool
 *  is deliberately the larger of the two). */
fn taken_identifiers(root: &XmlElement) -> HashSet<String> {
    let mut taken = HashSet::new();
    let mut stack = vec![root.clone()];
    while let Some(element) = stack.pop() {
        for (name, value) in element.element().attributes() {
            let local = name.local_name_str();
            if local == "id" || local == "metaid" {
                taken.insert(value.as_str().to_string());
            }
        }
        stack.extend(element.child_elements());
    }
    taken
}

fn op_duplicate(root: &XmlElement, path: &str) -> Result<Value, EditError> {
    let element = resolve_path(root, path)?;
    let parent = element.parent().ok_or_else(|| {
        EditError::invalid("the document root cannot be duplicated; open a new document instead")
    })?;
    let clone = element.element().deep_clone()?;

    // Fresh identifiers: every `id`/`metaid` in the clone gets `<old>_copy` (then `_copy2`,
    // `_copy3`, ... until it is free). The references INSIDE the clone still point at the
    // original objects — rewiring them is the rename refactoring of task C6 (needs B2); the UI
    // says so next to the Duplicate button.
    let mut taken = taken_identifiers(root);
    let mut renamed: Vec<Value> = Vec::new();
    // The walk starts at the clone itself (Element is a cheap handle to the arena node, so the
    // clone and everything reached through it are the node that will be inserted).
    let mut walk = vec![clone.clone()];
    while let Some(element) = walk.pop() {
        walk.extend(element.child_elements());
        for (name, value) in element.attributes() {
            let local = name.local_name_str();
            if local != "id" && local != "metaid" {
                continue;
            }
            let old = value.as_str().to_string();
            let mut candidate = format!("{old}_copy");
            let mut counter = 2;
            while taken.contains(&candidate) {
                candidate = format!("{old}_copy{counter}");
                counter += 1;
            }
            taken.insert(candidate.clone());
            element.remove_attribute(&name);
            element
                .set_attribute_checked(name.clone(), &candidate)
                .map_err(|error| {
                    EditError::internal(format!("the duplicated identifier was refused: {error}"))
                })?;
            renamed.push(json!({ "old": old, "new": candidate }));
        }
    }

    // The clone lands directly after the original in the same list (or at the end of the parent
    // when the original was the last child).
    let siblings = parent.element().node().child_elements();
    let position = siblings
        .iter()
        .position(|sibling| sibling.node().ptr_eq(&element.element().node()));
    match position {
        Some(position) if position + 1 < siblings.len() => {
            parent
                .element()
                .node()
                .insert_before(siblings[position + 1].node(), clone.node());
        }
        _ => parent.element().node().append_child(clone.node()),
    }
    Ok(json!({
        "kind": "duplicated",
        "path": structural_path(&XmlElement::new(clone)),
        "renamed": renamed,
    }))
}

fn op_move(root: &XmlElement, path: &str, new_index: usize) -> Result<(), EditError> {
    let element = resolve_path(root, path)?;
    let parent = element.parent().ok_or_else(|| {
        EditError::invalid("the document root cannot be moved; it has no siblings")
    })?;
    // The no-op guard (task C10.3.1): a move that would leave the element at its CURRENT position
    // changes nothing — not even the whitespace between siblings — so it is answered as a clean
    // no-transaction (no serialisation change, no history entry), like the other no-ops. Without
    // it, a detach+re-insert at the same index would churn the text nodes around the element.
    let siblings = parent.child_elements();
    let current = siblings.iter().position(|sibling| sibling == &element);
    if new_index >= siblings.len() {
        if current == Some(siblings.len() - 1) {
            return Ok(()); // already last: "append" is where it sits
        }
    } else if current == Some(new_index) {
        return Ok(()); // already at the target index
    }
    element.element().node().detach();
    // `new_index` is the position among the parent's element children AFTER the move (the list
    // without the element itself); past the end means "append".
    let children = parent.element().node().child_elements();
    let index = new_index.min(children.len());
    if index >= children.len() {
        parent
            .element()
            .node()
            .append_child(element.element().node());
    } else {
        parent
            .element()
            .node()
            .insert_before(children[index].node(), element.element().node());
    }
    Ok(())
}

/* -------------------------------------------------------------------------------------------- */
/* The formula editing (task C5; workbench spec section 8 F-MATH)                                 */
/* -------------------------------------------------------------------------------------------- */

/** The elements whose `<math>` child the `setMath` op replaces or creates, keyed by the field
 *  form the protocol addresses it with:
 *
 *  - `math` — the addressed element IS a formula site: any element of the library's object model
 *    that holds a `<math>` child (the spec's F-MATH list — kinetic law, rule, initial
 *    assignment, constraint, event trigger — plus the other sites the library models: a plain
 *    L2 `<rule>`, a `parameterRule`, an `eventAssignment`, a qual `functionDefinition`/
 *    `functionTerm`, and an arrays `index`. The tag check is the LOCAL name, so `arrays:index`
 *    matches too);
 *  - `kineticLaw.math` — the addressed element is the REACTION; its `<kineticLaw>` is found, or
 *    created when the reaction does not have one yet (the create dialog makes reactions without
 *    a law, and the formula editor's Apply is what lands the law);
 *  - `trigger.math` — the addressed element is the EVENT; its `<trigger>` must exist.
 *
 * The field check is deliberate (the C5 advisor's condition): a `setMath` addressed at the wrong
 * element is a refused request with an honest message, never a `<math>` grafted onto an object
 * that has no formula site. */
fn set_math_holder(target: &XmlElement, field: &str) -> Result<XmlElement, EditError> {
    match field {
        "math" => {
            const HOSTS: &[&str] = &[
                "rule",
                "rateRule",
                "assignmentRule",
                "parameterRule",
                "constraint",
                "trigger",
                "eventAssignment",
                "kineticLaw",
                "initialAssignment",
                "functionDefinition",
                "functionTerm",
                "index",
            ];
            let name = target.tag_name();
            if HOSTS.contains(&name.as_str()) {
                Ok(target.clone())
            } else {
                Err(EditError::invalid(format!(
                    "the element \"{name}\" is not a formula site; the field \"math\" addresses \
                     an element that holds a <math> child (a rule, an assignment, a constraint, \
                     a trigger, a kinetic law, a function definition/term, an arrays index)"
                )))
            }
        }
        "kineticLaw.math" => {
            if target.tag_name() != "reaction" {
                return Err(EditError::invalid(format!(
                    "the field \"kineticLaw.math\" addresses a reaction, not a \"{}\"",
                    target.tag_name()
                )));
            }
            if let Some(existing) = target
                .child_elements()
                .into_iter()
                .find(|child| child.tag_name() == "kineticLaw")
            {
                return Ok(existing);
            }
            // A reaction without a kinetic law yet: the container is created (unqualified, so it
            // inherits the document's default namespace like every core element) and the new
            // `<math>` lands inside it — one transaction, as the whole edit is.
            let element = create_element(target.element(), "kineticLaw", None)?;
            target.element().node().append_child(element.node());
            Ok(XmlElement::new(element))
        }
        "trigger.math" => {
            if target.tag_name() != "event" {
                return Err(EditError::invalid(format!(
                    "the field \"trigger.math\" addresses an event, not a \"{}\"",
                    target.tag_name()
                )));
            }
            // SBML gives the event a single optional `<trigger>` as a DIRECT child (the
            // library's `Event::trigger` is the same shape, and the validator reports a
            // `listOfTriggers` container as an unknown child — task C5's fixture work confirmed
            // it against the library's own fixtures).
            target
                .child_elements()
                .into_iter()
                .find(|child| child.tag_name() == "trigger")
                .ok_or_else(|| {
                    EditError::not_found(
                        "the event has no <trigger> element; add one before editing its \
                         formula",
                    )
                })
        }
        other => Err(EditError::invalid(format!(
            "unknown formula field \"{other}\" (the fields are \"math\", \"kineticLaw.math\" \
             and \"trigger.math\")"
        ))),
    }
}

/** Replaces (or creates) the `<math>` child of a formula site with the tree the infix text
 *  denotes. The parse runs the library's `math::infix` parser — the same one the binding layer's
 *  `MathNode.parseInfix` bridge calls — in the document being edited, so the new expression is an
 *  arena node of it; the expression lands inside a fresh `<math>` built by the library's own
 *  `Math` type (which carries the MathML namespace declaration, the one node of a formula that
 *  has it), and any existing `<math>` children of the site are detached — a site holds one. */
fn op_set_math(
    root: &XmlElement,
    path: &str,
    field: &str,
    infix_text: &str,
) -> Result<(), EditError> {
    let target = resolve_path(root, path)?;
    let holder = set_math_holder(&target, field)?;
    let xml_document = root.element().document();
    let expression = infix::parse(&xml_document, infix_text).map_err(|errors| {
        let message = match errors.len() {
            0 => "the formula text was refused".to_string(),
            1 => format!("the formula does not parse: {}", errors[0].message()),
            count => format!(
                "the formula does not parse: {} (+{} more)",
                errors[0].message(),
                count - 1
            ),
        };
        EditError::value(message)
    })?;
    // The library's own formula type builds the `<math>` root with its MathML namespace
    // declaration and attaches the expression (spec rule 10201: the declaration lives on `math`
    // and nowhere else in a formula built through the construction helpers).
    let formula = Math::new(xml_document, expression);
    for child in holder.element().node().child_elements() {
        if child.local_name().as_str() == "math" {
            child.node().detach();
        }
    }
    let element = formula.xml_element().element().clone();
    holder.element().node().append_child(element.node());
    Ok(())
}

/* -------------------------------------------------------------------------------------------- */
/* The notes operation (task C9, spec section 8 F-EDIT "Edit notes (P1)")                        */
/* -------------------------------------------------------------------------------------------- */

/** Replaces the `<notes>` content of the element at `path` with the XHTML source `xhtml` (the
 *  spec's "a plain textarea for XHTML source with live preview"): ONE transaction like every
 *  edit.
 *
 *  The source is parsed as an XML FRAGMENT: it is wrapped in a synthetic root that declares the
 *  XHTML default namespace, so unqualified elements (`<p>…</p>`) land in the namespace the SBML
 *  notes content model requires, while the source's own declarations (a prefixed
 *  `<xhtml:p xmlns:xhtml=…>`, an explicit `xmlns=`) are honoured as written. The parsed children
 *  are deep-cloned into the document and attached to the element's `<notes>` — created as the
 *  element's first child when it does not have one yet (the library validates no child ORDER for
 *  notes/annotation, and real-world documents carry them among the first children).
 *
 *  An EMPTY source clears the `<notes>` content; when there is no `<notes>` and the source is
 *  empty, nothing happens (a clean no-op — the serialisation does not move and the worker answers
 *  it as no-transaction). A source that is not well-formed XML is refused with the parser's
 *  message; nothing is written (the transport is text→text: a refusal never reaches the history).
 *
 *  The XHTML namespace declaration is ensured on the `<notes>` element itself when it is not
 *  already in scope: the DOM writer stores declarations per node and writes exactly what is
 *  stored (xml-dom's documented, deliberately-not-smart serialisation), so a cloned child without
 *  a declaration would re-parse into a DIFFERENT namespace — the round trip would not be stable.
 *  With the declaration on `<notes>`, serialise → re-open → serialise leaves the notes content
 *  byte-stable (the unit test pins it). */
fn op_set_notes(root: &XmlElement, path: &str, xhtml: &str) -> Result<(), EditError> {
    use biodivine_lib_xml_dom::{Document, NodeContent};

    let target = resolve_path(root, path)?;
    let dom = target.element().clone();
    let document = dom.document();

    // Parse the source as a fragment: the wrapper's default namespace is what unqualified
    // elements inherit; everything the source declares itself stays as written.
    let wrapped = format!(
        "<sbml-workbench-notes-fragment xmlns=\"http://www.w3.org/1999/xhtml\">{xhtml}</sbml-workbench-notes-fragment>"
    );
    let fragment = Document::parse_string(&wrapped).map_err(|error| {
        EditError::value(format!("the notes source is not well-formed XML: {error}"))
    })?;
    let fragment_root = fragment
        .root()
        .ok_or_else(|| EditError::value("the notes source parsed to no element"))?;
    let moved: Vec<NodeContent> = fragment_root
        .children()
        .into_iter()
        .map(|child| child.content())
        .collect();
    let source_is_empty = moved.is_empty();

    // The `<notes>` child: reused when it exists, created (as the first child) when it does not.
    let notes = match dom
        .child_elements()
        .into_iter()
        .find(|child| child.local_name().as_str() == "notes")
    {
        Some(existing) => existing,
        None => {
            if source_is_empty {
                // Nothing to write and nothing to clear: a clean no-op.
                return Ok(());
            }
            let name = QualifiedName::without_namespace("notes").map_err(|error| {
                EditError::internal(format!("\"notes\" is not a valid element name: {error}"))
            })?;
            let created = document.create_element(name);
            dom.node().insert_child(0, created.node());
            created
        }
    };

    // Clear the previous content, then attach the source's children (deep-cloned into THIS
    // document — the fragment's tree belongs to a temporary one).
    for child in notes.children() {
        child.detach();
    }
    for content in moved {
        match content {
            NodeContent::Element(element) => {
                let cloned = element.deep_clone_into(&document).map_err(|error| {
                    EditError::internal(format!(
                        "the notes source could not be copied into the document: {error}"
                    ))
                })?;
                notes.node().append_child(cloned.node());
            }
            NodeContent::Text(text) => {
                let node = document.create_text(text.as_str()).map_err(|error| {
                    EditError::internal(format!(
                        "the notes source's text could not be copied: {error}"
                    ))
                })?;
                notes.node().append_child(node);
            }
            NodeContent::Comment(comment) => {
                let node = document.create_comment(comment.as_str()).map_err(|error| {
                    EditError::internal(format!(
                        "the notes source's comment could not be copied: {error}"
                    ))
                })?;
                notes.node().append_child(node);
            }
            NodeContent::CData(cdata) => {
                let node = document.create_cdata(cdata.as_str()).map_err(|error| {
                    EditError::internal(format!(
                        "the notes source's CDATA could not be copied: {error}"
                    ))
                })?;
                notes.node().append_child(node);
            }
            NodeContent::ProcessingInstruction(..) => {
                return Err(EditError::value(
                    "the notes source contains a processing instruction, which the notes \
                     content model does not allow",
                ));
            }
        }
    }

    // Ensure the XHTML namespace is declared on `<notes>` when it is not already bound to the
    // same URI in scope (the writer stores and writes declarations per node — see the doc above).
    let xhtml_namespace =
        Namespace::without_prefix(biodivine_lib_sbml::URL_HTML).map_err(|error| {
            EditError::internal(format!("the XHTML namespace is not usable: {error}"))
        })?;
    let already_bound = notes
        .lookup_namespace(None)
        .is_some_and(|binding| binding.has_same_uri(&xhtml_namespace));
    if !already_bound && !source_is_empty {
        notes.declare_namespace(xhtml_namespace);
    }
    Ok(())
}

/* -------------------------------------------------------------------------------------------- */
/* The annotation editing (task C10.3.1; workbench spec section 8 F-EDIT "Edit annotations       */
/* (P2)": add/remove qualifier URIs and the advanced raw-XML swap)                               */
/* -------------------------------------------------------------------------------------------- */

/** The RDF namespace the annotation qualifiers of SBML models live in (the `rdf:` prefix every
 *  fixture declares). The library does not carry a constant for it (its namespace table covers
 *  the SBML packages), so the workbench names the three URIs it edits by here. */
const URL_RDF: &str = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
/** The two qualifier namespaces the annotation editor offers (spec section 8 F-INSPECT/F-EDIT:
 *  `bqbiol:*` and `bqmodel:*`). Documents spell them with a trailing `/` or `#`; both are accepted
 *  as the target of a write (the editor passes the variant the document already uses when it has
 *  one — the UI's job), and both render under the same readable label (`lib/annotations.ts`). */
const URL_BQBIOL: &str = "http://biomodels.net/biology-qualifiers/";
const URL_BQMODEL: &str = "http://biomodels.net/model-qualifiers/";

/** The local names of the RDF structural elements: containers and leaves of the qualifier shape,
 *  NOT qualifiers themselves. A resource-bearing element's qualifier is its nearest ancestor
 *  whose local name is outside this set (the same rule `lib/outline.ts`'s annotation walk uses). */
const RDF_STRUCTURAL: &[&str] = &[
    "RDF",
    "Description",
    "Bag",
    "Seq",
    "li",
    "Statement",
    "node",
    "type",
    "ID",
];

/** The conventional prefixes for the URIs the annotation work meets (task C10.3.1). A URI outside
 *  the table gets a generated prefix (`ns1`, `ns2`, ...); an existing binding is always preferred
 *  over the table (a document that spells RDF under another prefix keeps its prefix). */
fn canonical_prefix(uri: &str) -> Option<&'static str> {
    match uri {
        URL_RDF => Some("rdf"),
        URL_BQBIOL => Some("bqbiol"),
        URL_BQMODEL => Some("bqmodel"),
        "http://purl.org/dc/terms/" => Some("dcterms"),
        "http://purl.org/dc/elements/1.1/" => Some("dc"),
        "http://www.copasi.org/static/sbml" => Some("copasi"),
        _ => None,
    }
}

/** Builds the `Namespace` for a URI under a prefix; the empty prefix means "the default
 *  namespace" (`Namespace::without_prefix`). */
fn namespace_for(uri: &str, prefix: &str) -> Result<Namespace, EditError> {
    if prefix.is_empty() {
        Namespace::without_prefix(uri).map_err(|error| {
            EditError::internal(format!("the namespace \"{uri}\" is not usable: {error}"))
        })
    } else {
        Namespace::prefixed(uri, prefix).map_err(|error| {
            EditError::internal(format!("the namespace \"{uri}\" is not usable: {error}"))
        })
    }
}

/** The prefixes already bound in scope at `scope` (the `None` entry = the default namespace). */
fn prefixes_in_scope(scope: &biodivine_lib_xml_dom::Element) -> Vec<Option<String>> {
    scope
        .namespaces_in_scope()
        .into_iter()
        .map(|(prefix, _namespace)| prefix.map(|prefix| prefix.as_str().to_string()))
        .collect()
}

/** A prefix that is free at `scope` (never collides with an in-scope binding). */
fn free_prefix(taken: &[Option<String>]) -> Result<String, EditError> {
    for counter in 1..=99u32 {
        let candidate = format!("ns{counter}");
        if !taken
            .iter()
            .any(|prefix| prefix.as_deref() == Some(candidate.as_str()))
        {
            return Ok(candidate);
        }
    }
    Err(EditError::internal(
        "the document already uses 99 generated namespace prefixes (ns1..ns99)",
    ))
}

/** Makes `uri` visible at `scope`, declaring a prefix on `scope` when no in-scope binding exists,
 *  and answers the prefix to create new elements under (the empty string = the default namespace,
 *  when the URI is bound as the default). The existing binding is NEVER rewritten: a document
 *  that spells a namespace under an unconventional prefix keeps it (the C8B lesson). */
fn ensure_uri_bound(
    scope: &biodivine_lib_xml_dom::Element,
    uri: &str,
) -> Result<String, EditError> {
    let in_scope = scope.namespaces_in_scope();
    // An existing binding of the URI, whatever its prefix (the C8B lesson: reuse, never rewrite).
    // The `None` prefix (the default namespace) answers as the empty string — {@link namespace_for}
    // reads it back as "unqualified, in that namespace".
    if let Some((prefix, _)) = in_scope
        .iter()
        .find(|(_, namespace)| namespace.as_ref().is_some_and(|ns| ns.uri() == uri))
    {
        return Ok(prefix
            .as_ref()
            .map(|prefix| prefix.as_str().to_string())
            .unwrap_or_default());
    }
    let taken = prefixes_in_scope(scope);
    let prefix = match canonical_prefix(uri) {
        Some(candidate) if !taken.iter().any(|p| p.as_deref() == Some(candidate)) => {
            candidate.to_string()
        }
        _ => free_prefix(&taken)?,
    };
    let namespace = namespace_for(uri, &prefix)?;
    scope.declare_namespace(namespace);
    Ok(prefix)
}

/** Creates an element with the given local name and optional namespace in `document`. The name
 *  is validated here (an invalid NCName is a refused request, never a panic). */
fn create_named(
    document: &biodivine_lib_xml_dom::Document,
    local: &str,
    namespace: Option<&Namespace>,
) -> Result<biodivine_lib_xml_dom::Element, EditError> {
    let name = match namespace {
        Some(namespace) => QualifiedName::with_namespace(local, namespace).map_err(|error| {
            EditError::invalid(format!("\"{local}\" is not a valid element name: {error}"))
        })?,
        None => QualifiedName::without_namespace(local).map_err(|error| {
            EditError::invalid(format!("\"{local}\" is not a valid element name: {error}"))
        })?,
    };
    Ok(document.create_element(name))
}

/** The `<annotation>` child of `target` (unqualified, like every fixture writes it), if any. */
fn find_annotation(target: &XmlElement) -> Option<XmlElement> {
    target
        .child_elements()
        .into_iter()
        .find(|child| child.tag_name() == "annotation")
}

/** The child of `element` named `local` in the namespace `uri`. */
fn child_in_namespace(element: &XmlElement, local: &str, uri: &str) -> Option<XmlElement> {
    element
        .child_elements()
        .into_iter()
        .find(|child| child.tag_name() == local && child.namespace_url() == uri)
}

/** Whether any element under `element` carries a `resource` attribute (any namespace — the RDF
 *  readers match it by LOCAL name, `lib/outline.ts`) with the value `resource`. */
fn has_resource_under(element: &XmlElement, resource: &str) -> bool {
    element
        .recursive_child_elements()
        .into_iter()
        .any(|candidate| {
            candidate
                .get_attribute("resource")
                .is_some_and(|value| value == resource)
        })
}

/** The nearest ancestor of `element` (up to but excluding `stop`) whose local name is outside
 *  {@link RDF_STRUCTURAL} — the qualifier element a resource-bearing leaf belongs to — as
 *  (local name, namespace URI). */
fn qualifier_ancestor(element: &XmlElement, stop: &XmlElement) -> Option<(String, String)> {
    let mut current = element.parent();
    while let Some(ancestor) = current {
        if ancestor == *stop {
            return None;
        }
        let local = ancestor.tag_name();
        if !RDF_STRUCTURAL.contains(&local.as_str()) {
            return Some((local, ancestor.namespace_url()));
        }
        current = ancestor.parent();
    }
    None
}

/** ADD half of the qualifier op: writes one `qualifier → resource` statement into the
 *  annotation, reusing the existing structure when it is there (the qualifier property element,
 *  its `rdf:Bag`) and creating what is missing (`rdf:RDF`, `rdf:Description`, the property, the
 *  `rdf:li`). Adding a statement that is already present is a clean no-op — the serialisation
 *  does not change, so the worker answers it as a no-transaction. */
fn add_qualifier_statement(
    target: &XmlElement,
    annotation: &XmlElement,
    namespace_uri: &str,
    qualifier: &str,
    resource: &str,
) -> Result<(), EditError> {
    let document = target.document();

    // The qualifier property: the existing one when the annotation already has it (a qualifier
    // with several resources is ONE property element with several `rdf:li` entries).
    let property = annotation
        .recursive_child_elements()
        .into_iter()
        .find(|child| child.tag_name() == qualifier && child.namespace_url() == namespace_uri);
    let property = match property {
        Some(property) => {
            if has_resource_under(&property, resource) {
                // Idempotent: the statement is already there; nothing changes (no-transaction).
                return Ok(());
            }
            property
        }
        None => {
            // The RDF containers: `rdf:RDF` under the annotation, `rdf:Description` under it
            // (carrying `rdf:about="#<id>"` when created and the object has an id — the shape
            // every fixture uses; an EXISTING Description is never touched). The declarations
            // are anchored where the created element SITs: a prefix declared on the `rdf:RDF`
            // node is in scope for everything below it, so the property and the leaf anchor
            // their namespaces there and inherit the document's existing bindings (the C8B
            // lesson — a document that spells the qualifier namespace under `bio:` keeps it).
            let rdf_prefix = ensure_uri_bound(&annotation.element().clone(), URL_RDF)?;
            let rdf_namespace = namespace_for(URL_RDF, &rdf_prefix)?;
            let rdf = child_in_namespace(annotation, "RDF", URL_RDF).unwrap_or_else(|| {
                let created = create_named(&document, "RDF", Some(&rdf_namespace))
                    .expect("the RDF name is fixed and valid");
                annotation.element().node().append_child(created.node());
                XmlElement::new(created)
            });
            let description =
                child_in_namespace(&rdf, "Description", URL_RDF).unwrap_or_else(|| {
                    let created = create_named(&document, "Description", Some(&rdf_namespace))
                        .expect("the Description name is fixed and valid");
                    // `rdf:about="#<id>"`: the described object's fragment reference.
                    if let Some(id) = target.get_attribute("id") {
                        let about = QualifiedName::with_namespace("about", &rdf_namespace)
                            .expect("the about name is fixed and valid");
                        created.set_attribute(about, format!("#{id}"));
                    }
                    rdf.element().node().append_child(created.node());
                    XmlElement::new(created)
                });
            // The property element itself, in the qualifier's namespace — anchored at the
            // Description, whose scope already carries the document's binding for the URI.
            let prefix = ensure_uri_bound(&description.element().clone(), namespace_uri)?;
            let namespace = namespace_for(namespace_uri, &prefix)?;
            let created = create_named(&document, qualifier, Some(&namespace))?;
            description.element().node().append_child(created.node());
            XmlElement::new(created)
        }
    };

    // The resource leaf: an `rdf:li` in the property's `rdf:Bag` (the bag created when the
    // property existed in a shape without one — the readers accept any nesting). Anchored at the
    // property: the `rdf:` binding above it (on the `rdf:RDF` node) is already in scope.
    let rdf_prefix = ensure_uri_bound(&property.element().clone(), URL_RDF)?;
    let rdf_namespace = namespace_for(URL_RDF, &rdf_prefix)?;
    let bag = child_in_namespace(&property, "Bag", URL_RDF).unwrap_or_else(|| {
        let created = create_named(&document, "Bag", Some(&rdf_namespace))
            .expect("the Bag name is fixed and valid");
        property.element().node().append_child(created.node());
        XmlElement::new(created)
    });
    let li = create_named(&document, "li", Some(&rdf_namespace))
        .expect("the li name is fixed and valid");
    let resource_name =
        QualifiedName::with_namespace("resource", &rdf_namespace).expect("the name is valid");
    li.set_attribute(resource_name, resource);
    bag.element().node().append_child(li.node());
    Ok(())
}

/** REMOVE half of the qualifier op: detaches the `rdf:li` carrying the resource (when a resource
 *  is given) or the whole qualifier property (when it is not), then prunes the RDF containers the
 *  removal emptied — up to, but never past, a container that still has content (a `Description`
 *  keeping its `dc:creator` text stays; an emptied `<annotation>` is removed, mirroring the
 *  notes' "an empty source clears the notes"). Answers whether anything was removed; `false` is
 *  a clean no-op (no serialisation change → no transaction). */
fn remove_qualifier_statement(
    annotation: &XmlElement,
    namespace_uri: &str,
    qualifier: &str,
    resource: Option<&str>,
) -> Result<bool, EditError> {
    let matches: Vec<XmlElement> = annotation
        .recursive_child_elements()
        .into_iter()
        .filter(|candidate| match resource {
            Some(resource) => {
                candidate
                    .get_attribute("resource")
                    .is_some_and(|value| value == resource)
                    && qualifier_ancestor(candidate, annotation)
                        .is_some_and(|(local, uri)| local == qualifier && uri == namespace_uri)
            }
            None => candidate.tag_name() == qualifier && candidate.namespace_url() == namespace_uri,
        })
        .collect();
    if matches.is_empty() {
        return Ok(false);
    }
    for element in &matches {
        // The qualifier element the leaf belongs to (computed BEFORE the detach: the parent chain
        // dies with it). The cascade prunes it too when the removal emptied it — a qualifier is
        // not an RDF structural name, so the set alone would stop there.
        let qualifier = qualifier_ancestor(element, annotation).map(|(local, _)| local);
        // The parent chain must be captured BEFORE the detach: a detached node has no parent.
        let mut current = element.element().node().parent_element();
        element.element().node().detach();
        // The cascade: detach the now-empty RDF containers above the removal, bottom-up. A
        // container that still has content (a `Description` keeping its `dc:creator`, say) stops
        // the walk — its content is not the annotation editor's to prune.
        while let Some(container) = current {
            let local = container.local_name().as_str().to_string();
            let is_container = local == "annotation"
                || RDF_STRUCTURAL.contains(&local.as_str())
                || qualifier.as_deref() == Some(local.as_str());
            if !is_container || container.node().child_element_count() > 0 {
                break;
            }
            let parent = container.node().parent_element();
            container.node().detach();
            current = parent;
        }
    }
    Ok(true)
}

/** The `annotationQualifier` op (task C10.3.1): adds or removes ONE qualifier statement
 *  (`bqbiol:*`/`bqmodel:*` by URI) on the addressed object's `<annotation>`, creating or pruning
 *  the RDF structure around it. ONE transaction like every edit; the caller addresses the
 *  OBJECT — the helper finds or creates its `<annotation>`. */
fn op_annotation_qualifier(
    root: &XmlElement,
    path: &str,
    action: &str,
    namespace_uri: &str,
    qualifier: &str,
    resource: Option<&str>,
) -> Result<(), EditError> {
    if namespace_uri.is_empty() {
        return Err(EditError::invalid(
            "the qualifier request needs a non-empty \"namespaceUri\"",
        ));
    }
    if qualifier.is_empty() {
        return Err(EditError::invalid(
            "the qualifier request needs a non-empty \"qualifier\"",
        ));
    }
    let target = resolve_path(root, path)?;
    match action {
        "add" => {
            let resource = resource.filter(|value| !value.is_empty()).ok_or_else(|| {
                EditError::invalid("adding a qualifier needs a non-empty \"resource\" URI")
            })?;
            let annotation = find_annotation(&target).unwrap_or_else(|| {
                let created = create_named(&target.document(), "annotation", None)
                    .expect("the annotation name is fixed and valid");
                target.element().node().append_child(created.node());
                XmlElement::new(created)
            });
            add_qualifier_statement(&target, &annotation, namespace_uri, qualifier, resource)
        }
        "remove" => {
            let annotation = match find_annotation(&target) {
                Some(annotation) => annotation,
                None => return Ok(()), // nothing to remove: a clean no-op
            };
            remove_qualifier_statement(&annotation, namespace_uri, qualifier, resource).map(|_| ())
        }
        other => Err(EditError::invalid(format!(
            "unknown annotation action \"{other}\" (the actions are \"add\" and \"remove\")"
        ))),
    }
}

/** Collects the namespace URIs the `subtree` USES (its elements' and its qualified attributes'
 *  namespaces; the `xmlns` machinery itself excluded), de-duplicated, in discovery order. */
fn collect_used_uris(element: &biodivine_lib_xml_dom::Element, out: &mut Vec<String>) {
    if let Some(namespace) = element.namespace() {
        let uri = namespace.uri();
        if !uri.is_empty() && !out.iter().any(|known| known == uri) {
            out.push(uri.to_string());
        }
    }
    for name in element.attributes().keys() {
        if name.local_name_str() == "xmlns" || name.local_name_str().starts_with("xmlns:") {
            continue; // a declaration, not a use
        }
        if let Some(namespace) = name.namespace() {
            let uri = namespace.uri();
            if !uri.is_empty() && !out.iter().any(|known| known == uri) {
                out.push(uri.to_string());
            }
        }
    }
    for child in element.node().child_elements() {
        collect_used_uris(&child, out);
    }
}

/** The namespace URIs the `subtree` DECLARES anywhere inside it (every node's declarations — a
 *  detached subtree's `namespaces_in_scope` sees only its root's, and the declarations of a
 *  fixture-style annotation sit on the `rdf:RDF` node, not on the `<annotation>` root). */
fn own_declared_uris(subtree: &biodivine_lib_xml_dom::Element, out: &mut Vec<String>) {
    for (_, namespace) in subtree.namespaces_in_scope() {
        if let Some(ns) = namespace {
            let uri = ns.uri();
            if !uri.is_empty() && !out.iter().any(|known| known == uri) {
                out.push(uri.to_string());
            }
        }
    }
    for child in subtree.node().child_elements() {
        own_declared_uris(&child, out);
    }
}

/** The C9 (`op_set_notes`) lesson, applied to the annotation swap: the xml-dom writer stores and
 *  writes declarations PER NODE, so a subtree moved into the document loses the declarations that
 *  lived on a node the move discarded — the notes op hit exactly this (the fragment wrapper's
 *  declarations died with the wrapper). For the swap, every URI the incoming subtree USES must
 *  therefore be bound at the insertion point: the source fragment is well-formed XML, so its own
 *  declarations travel with the clone; this pass is the guarantee that anything else the subtree
 *  uses (a URI in scope only through a node the swap replaced, a future parser leniency) gets a
 *  declaration on the subtree — the document's existing prefix when it has a binding for the
 *  URI, the conventional prefix otherwise. With a well-formed source this is defence in depth;
 *  `tests/annotationEdits.test.ts` pins both halves (an undeclared prefix is a clean parse
 *  refusal; a differently-prefixed swap keeps the document reading). */
fn ensure_subtree_namespaces(
    scope: &biodivine_lib_xml_dom::Element,
    subtree: &biodivine_lib_xml_dom::Element,
) -> Result<(), EditError> {
    let mut used = Vec::new();
    collect_used_uris(subtree, &mut used);
    let mut visible: Vec<String> = scope
        .namespaces_in_scope()
        .into_iter()
        .filter_map(|(_, namespace)| namespace.map(|ns| ns.uri().to_string()))
        .collect();
    own_declared_uris(subtree, &mut visible);
    let mut taken = prefixes_in_scope(scope);
    taken.extend(
        subtree
            .namespaces_in_scope()
            .into_iter()
            .map(|(prefix, _)| prefix.map(|prefix| prefix.as_str().to_string())),
    );
    for uri in used {
        if visible.contains(&uri) {
            continue;
        }
        let prefix = match canonical_prefix(&uri) {
            Some(candidate) if !taken.iter().any(|p| p.as_deref() == Some(candidate)) => {
                candidate.to_string()
            }
            _ => free_prefix(&taken)?,
        };
        let namespace = namespace_for(&uri, &prefix)?;
        subtree.declare_namespace(namespace);
        taken.push(Some(prefix));
        visible.push(uri);
    }
    Ok(())
}

/** The `setAnnotation` op (task C10.3.1; spec section 8 F-EDIT "Edit annotations (P2): ... edit
 *  raw annotation XML as an advanced option"): swaps the object's whole `<annotation>` element
 *  for the source element the request carries. The source is parsed as XML BEFORE anything is
 *  touched — a source that is not well-formed is a clean `valueError` with the parser's message,
 *  and (the transaction discipline of `applyEditTransaction`) nothing is written: no history
 *  entry, no revision move, no half-applied swap. An empty source REMOVES the annotation (the
 *  notes' semantics); with no annotation and an empty source nothing moves (no-transaction).
 *  The swap preserves position (the new element takes the old one's index) and namespace
 *  declarations ({@link ensure_subtree_namespaces}: the C9 lesson). */
fn op_set_annotation(root: &XmlElement, path: &str, xml: &str) -> Result<(), EditError> {
    use biodivine_lib_xml_dom::Document;

    let target = resolve_path(root, path)?;
    let dom = target.element().clone();
    let existing = find_annotation(&target);
    let source_text = xml.trim();

    if source_text.is_empty() {
        if let Some(annotation) = existing {
            annotation.element().node().detach();
        }
        return Ok(());
    }

    // Parse FIRST: the well-formedness gate the advisor's condition asks for. Nothing below this
    // point mutates the document, so a failure here leaves the serialisation untouched.
    let fragment = Document::parse_string(source_text).map_err(|error| {
        EditError::value(format!(
            "the annotation source is not well-formed XML: {error}"
        ))
    })?;
    let source = fragment
        .root()
        .ok_or_else(|| EditError::value("the annotation source parsed to no element"))?;
    if source.local_name().as_str() != "annotation" {
        return Err(EditError::value(format!(
            "the annotation source must be a single <annotation> element, not \"{}\" — copy \
             the element the raw view shows and edit its CONTENT",
            source.local_name().as_str()
        )));
    }

    let document = dom.document();
    let cloned = source.deep_clone_into(&document).map_err(|error| {
        EditError::internal(format!(
            "the annotation source could not be copied into the document: {error}"
        ))
    })?;
    ensure_subtree_namespaces(&dom, &cloned)?;

    match existing {
        Some(annotation) => {
            // Same position: the new element takes the old one's index, then the old one goes.
            let index = annotation.element().node().index_in_parent().unwrap_or(0);
            dom.node().insert_child(index, cloned.node());
            annotation.element().node().detach();
        }
        None => dom.node().append_child(cloned.node()),
    }
    Ok(())
}

/* -------------------------------------------------------------------------------------------- */
/* The entry points                                                                              */
/* -------------------------------------------------------------------------------------------- */
/* The enable-package operation (task C8, spec section 8 F-EDIT "Enable package")               */
/* -------------------------------------------------------------------------------------------- */

/** The `required` policy of a package, derived from the library's OWN value rules for the
 *  `<prefix>:required` attribute (task C8 part 2; correcting task B3's finding B3-1, whose probe
 *  tested only the DEFAULT value and so missed the two packages whose rule demands `"false"`):
 *
 *  - `RuleTrue` — a rule REQUIRES `required="true"`: arrays-10203, comp-20212, distrib-20103,
 *    dyn-10203, multi-20103 (`activate_package`'s default `"false"` would fail exactly those);
 *  - `RuleFalse` — a rule REQUIRES `required="false"`: groups-20103, req-10103 (a requested
 *    `"true"` would fail exactly those);
 *  - `Either` — no value rule (only the boolean-type rules): fbc, qual, layout honour the
 *    request and default to `"false"`.
 *
 *  Recorded in `docs/API-FINDINGS.md` (C8B-1) — the correction is the workbench's, the rules are
 *  the library's own (`src/constants/package_value_rules.rs`). */
enum RequiredPolicy {
    RuleTrue,
    RuleFalse,
    Either,
}

/** The ten packages the library types, with the `required` policy of each. */
fn package_policy(name: &str) -> Option<(biodivine_lib_sbml::xml::Namespace, RequiredPolicy)> {
    match name {
        "qual" => Some((biodivine_lib_sbml::NS_QUAL, RequiredPolicy::Either)),
        "fbc" => Some((biodivine_lib_sbml::NS_FBC, RequiredPolicy::Either)),
        "comp" => Some((biodivine_lib_sbml::NS_COMP, RequiredPolicy::RuleTrue)),
        "layout" => Some((biodivine_lib_sbml::NS_LAYOUT, RequiredPolicy::Either)),
        "groups" => Some((biodivine_lib_sbml::NS_GROUPS, RequiredPolicy::RuleFalse)),
        "multi" => Some((biodivine_lib_sbml::NS_MULTI, RequiredPolicy::RuleTrue)),
        "distrib" => Some((biodivine_lib_sbml::NS_DISTRIB, RequiredPolicy::RuleTrue)),
        "arrays" => Some((biodivine_lib_sbml::NS_ARRAYS, RequiredPolicy::RuleTrue)),
        "dyn" => Some((biodivine_lib_sbml::NS_DYN, RequiredPolicy::RuleTrue)),
        "req" => Some((biodivine_lib_sbml::NS_REQ, RequiredPolicy::RuleFalse)),
        _ => None,
    }
}

/** Declares one of the ten typed packages on the document: the library's `activate_package`
 *  declares the conventional prefix and keeps an existing `required="true"`, then the policy
 *  above corrects the `required` attribute to the applied value (the root's
 *  `<prefix>:required` in the package's namespace — found by its local name and namespace URI, so
 *  a document that bound the package under an unconventional prefix is corrected consistently on
 *  every `required` attribute it carries). Answers what was applied, for the worker's record. */
fn op_enable_package(
    document: &Sbml,
    package: &str,
    required: Option<bool>,
) -> Result<Value, EditError> {
    let Some((namespace, policy)) = package_policy(package) else {
        return Err(EditError::invalid(format!(
            "\"{package}\" is not one of the ten packages the library types (the enable-package \
             operation knows qual, fbc, comp, layout, groups, multi, distrib, arrays, dyn and \
             req); the untyped packages (render, spatial) carry no typed content to enable"
        )));
    };
    let applied = match policy {
        RequiredPolicy::RuleTrue => true,
        RequiredPolicy::RuleFalse => false,
        RequiredPolicy::Either => required.unwrap_or(false),
    };
    document.activate_package(namespace).map_err(|error| {
        EditError::internal(format!(
            "the library refused to declare the package \"{package}\": {error}"
        ))
    })?;
    let root: XmlElement = document.xml_element().clone();
    let wanted = if applied { "true" } else { "false" };
    let package_uri = namespace.1;
    let mut corrections = Vec::new();
    for (name, value) in root.element().attributes() {
        let is_package_required = name.local_name_str() == "required"
            && name
                .namespace()
                .is_some_and(|namespace| namespace.uri() == package_uri);
        if is_package_required && value.as_str() != wanted {
            corrections.push(name.clone());
        }
    }
    for name in corrections {
        root.element()
            .set_attribute_checked(name, wanted)
            .map_err(|error| {
                EditError::internal(format!(
                "the package \"{package}\" is declared but its required attribute could not be \
                 set: {error}"
            ))
            })?;
    }
    Ok(json!({
        "kind": "done",
        "package": package,
        "required": applied,
        "policy": match policy {
            RequiredPolicy::RuleTrue => "ruleTrue",
            RequiredPolicy::RuleFalse => "ruleFalse",
            RequiredPolicy::Either => "either",
        },
    }))
}

/* -------------------------------------------------------------------------------------------- */
/* The layout position saving (task C10.2.1; workbench spec section 8 F-NET P2 "Saving positions  */
/* back into the layout package is P2: create or update `Layout` glyphs")                        */
/* -------------------------------------------------------------------------------------------- */

/** The kind of a graph node whose position is saved: the three node kinds the network view draws
 *  (species ellipses, reaction rectangles, compartment compounds — the ARCHITECTURE §4h counting
 *  convention). */
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LayoutNodeKind {
    Species,
    Reaction,
    Compartment,
}

impl LayoutNodeKind {
    /** The glyph's list container, the glyph's element name and the local name of the attribute
     *  that references the model object (the layout package's `layout:species`, `layout:reaction`,
     *  `layout:compartment`). */
    fn glyph_shape(self) -> (&'static str, &'static str, &'static str) {
        match self {
            LayoutNodeKind::Species => ("listOfSpeciesGlyphs", "speciesGlyph", "species"),
            LayoutNodeKind::Reaction => ("listOfReactionGlyphs", "reactionGlyph", "reaction"),
            LayoutNodeKind::Compartment => {
                ("listOfCompartmentGlyphs", "compartmentGlyph", "compartment")
            }
        }
    }

    /** The prefix of the generated glyph ids (`sg_…`, `rg_…`, `cg_…`). */
    fn id_prefix(self) -> &'static str {
        match self {
            LayoutNodeKind::Species => "sg",
            LayoutNodeKind::Reaction => "rg",
            LayoutNodeKind::Compartment => "cg",
        }
    }

    /** The default bounding-box size of a CREATED glyph (the fixture's convention for species and
     *  reaction glyphs; a compartment glyph gets a roomier default — recorded in DECISIONS.md,
     *  D61). Existing glyphs keep THEIR stored dimensions: only the position is written. */
    fn default_size(self) -> (f64, f64) {
        match self {
            LayoutNodeKind::Species => (40.0, 20.0),
            LayoutNodeKind::Reaction => (60.0, 20.0),
            LayoutNodeKind::Compartment => (120.0, 80.0),
        }
    }
}

/** One node's on-screen position to store: the graph node's identity (kind + referenced SId) and
 *  the position of its CENTRE in the graph's coordinate space. The mapping to glyph coordinates
 *  (centre minus half the stored width/height, no flip — D37's convention read backwards, D61) is
 *  the operation's; the caller supplies exactly what is on screen. */
struct LayoutNodePosition {
    kind: LayoutNodeKind,
    ref_id: String,
    x: f64,
    y: f64,
}

/** Formats one layout coordinate: rounded to two decimals (the stored form stays readable and
 *  the centre mapping is exact to the cent — the e2e's tolerance), zero without its sign. */
fn format_layout_number(value: f64) -> String {
    let rounded = (value * 100.0).round() / 100.0;
    if rounded == 0.0 {
        "0".to_string()
    } else {
        format!("{rounded}")
    }
}

/** Whether an element carries the layout-package local name `local`: the canonical URL, no
 *  namespace at all, or ANY namespace whose URL contains "layout" (the same leniency as the
 *  read side's `lib/layoutWalk.ts` — documents bind the layout package under URLs the published
 *  table does not list, e.g. the bundled Mukandavire2020 example; D61 records the finding). */
fn is_layout_element(element: &XmlElement, local: &str) -> bool {
    let url = element.namespace_url();
    element.tag_name() == local && (url.is_empty() || url.contains("layout"))
}

/** Reads one attribute of `element` by its LOCAL name, accepting the canonical layout namespace,
 *  no namespace and any "layout"-containing URL (the walk's leniency, the write side's mirror).
 *  Answers the attribute's qualified name together with its value — the qualified name is what a
 *  later write must reuse so an update replaces the stored attribute instead of adding a second
 *  one under a different expanded name. */
fn layout_attribute(
    element: &XmlElement,
    local: &str,
) -> Option<(biodivine_lib_xml_dom::QualifiedName, String)> {
    let uri = biodivine_lib_sbml::NS_LAYOUT.1;
    element
        .element()
        .attributes_with_local_name(local)
        .into_iter()
        .find(|(name, _value)| {
            name.namespace().is_none_or(|namespace| {
                let url = namespace.uri();
                url == uri || url.contains("layout")
            })
        })
        .map(|(name, value)| (name, value.as_str().to_string()))
}

/** Finds the child element with the layout local name `local` (the lenient {@link
 *  is_layout_element} match). */
fn layout_child(parent: &XmlElement, local: &str) -> Option<XmlElement> {
    parent
        .child_elements()
        .into_iter()
        .find(|child| is_layout_element(child, local))
}

/** The document's `<listOfLayouts>`: a child of the ROOT or of the `<model>` (the read walk's
 *  `findListOfLayouts`, the same two places — the library fixture stores it inside the model and
 *  rule layout-20201 speaks of the Model object). */
fn find_list_of_layouts(root: &XmlElement) -> Option<XmlElement> {
    for child in root.child_elements() {
        if is_layout_element(&child, "listOfLayouts") {
            return Some(child);
        }
    }
    let model = root
        .child_elements()
        .into_iter()
        .find(|child| child.tag_name() == "model")?;
    model
        .child_elements()
        .into_iter()
        .find(|child| is_layout_element(child, "listOfLayouts"))
}

/** Creates a layout element (local name in the canonical layout namespace, resolved against the
 *  scope like every element the helper creates) and attaches it to `parent`. */
fn create_layout_child(parent: &XmlElement, local: &str) -> Result<XmlElement, EditError> {
    let uri = biodivine_lib_sbml::NS_LAYOUT.1;
    let element = create_element(parent.element(), local, Some(uri))?;
    parent.element().node().append_child(element.node());
    Ok(XmlElement::new(element))
}

/** Sets (or creates) the `<position>` child's `x`/`y` of a glyph's bounding box. The bounding box
 *  and the position are created when the stored glyph lacks them (a glyph without geometry is
 *  exactly what this operation repairs). The write REUSES an existing attribute's qualified name
 *  when the stored one carries a different layout URL than the canonical one — replacing beats
 *  adding a second `x` under another expanded name. */
fn set_glyph_position(glyph: &XmlElement, x: f64, y: f64) -> Result<(), EditError> {
    let bounding_box = match layout_child(glyph, "boundingBox") {
        Some(existing) => existing,
        None => create_layout_child(glyph, "boundingBox")?,
    };
    let position = match layout_child(&bounding_box, "position") {
        Some(existing) => existing,
        None => create_layout_child(&bounding_box, "position")?,
    };
    for (local, value) in [("x", x), ("y", y)] {
        let name = match layout_attribute(&position, local) {
            Some((existing_name, _)) => existing_name,
            None => attribute_qname(
                position.element(),
                local,
                Some(biodivine_lib_sbml::NS_LAYOUT.1),
            )?,
        };
        position
            .element()
            .set_attribute_checked(name, format_layout_number(value))
            .map_err(|error| {
                EditError::internal(format!("the layout position could not be written: {error}"))
            })?;
    }
    Ok(())
}

/** The `<dimensions>` child of a glyph's bounding box, as (width, height) when both parse. */
fn glyph_size(glyph: &XmlElement) -> Option<(f64, f64)> {
    let bounding_box = layout_child(glyph, "boundingBox")?;
    let dimensions = layout_child(&bounding_box, "dimensions")?;
    let width = layout_attribute(&dimensions, "width")?
        .1
        .parse::<f64>()
        .ok()?;
    let height = layout_attribute(&dimensions, "height")?
        .1
        .parse::<f64>()
        .ok()?;
    Some((width, height))
}

/** Every `layout:id` value in the document (the generated glyph ids must not collide with any). */
fn used_layout_ids(root: &XmlElement) -> HashSet<String> {
    let mut used = HashSet::new();
    for element in root.recursive_child_elements() {
        if let Some((_, value)) = layout_attribute(&element, "id") {
            used.insert(value);
        }
    }
    used
}

/** A fresh glyph id: `<prefix>_<refId>` when free, else the same with `_2`, `_3`, … (the refId is
 *  an SId, so the result is a valid XML name). */
fn fresh_glyph_id(prefix: &str, ref_id: &str, used: &mut HashSet<String>) -> String {
    let base = format!("{prefix}_{ref_id}");
    if used.insert(base.clone()) {
        return base;
    }
    for counter in 2.. {
        let candidate = format!("{base}_{counter}");
        if used.insert(candidate.clone()) {
            return candidate;
        }
    }
    unreachable!("the counter always finds a free id")
}

/** The layout position saving (the operation behind the network view's "Save positions…"; task
 *  C10.2.1). ONE call, ONE transaction: it enables the layout package when the document does not
 *  declare it (the C8B `op_enable_package` sequence — the layout policy allows either `required`
 *  value and the operation stores `"false"`, the `activate_package` default), finds or creates
 *  `<listOfLayouts>` → `<layout>` → `<dimensions>` + the glyph lists, then UPDATES the glyph of
 *  every node that has one and CREATES the glyphs of the nodes that do not.
 *
 *  The stored position is the graph's centre minus half the glyph's stored (or default) extent —
 *  the exact inverse of the read side's `boxCenter` mapping (`lib/modelLayout.ts`, D37's
 *  convention), so re-reading the document places every saved node exactly where it is on screen
 *  (D61 records the rationale: the on-screen positions are saved AS SHOWN, never re-computed by a
 *  layout run — fcose's seed-42 determinism is not pixel stability across runs).
 *
 *  The library's content model is STRICT (its `REQUIRED_CHILDREN` table): a `<layout>` must carry
 *  exactly one `<dimensions>` with width and height; every glyph must carry a `<boundingBox>`
 *  with a `<position>` (x, y) and `<dimensions>` (width, height); a `<reactionGlyph>` must carry
 *  a `<listOfSpeciesReferenceGlyphs>` with at least one `<speciesReferenceGlyph>`, which itself
 *  requires `layout:id` and `layout:speciesGlyph` naming an existing species glyph. A reaction
 *  glyph whose document has NO species glyph to reference is an honest refusal (the transaction
 *  writes nothing). */
fn op_save_layout_positions(
    document: &Sbml,
    root: &XmlElement,
    nodes: &[LayoutNodePosition],
) -> Result<Value, EditError> {
    let uri = biodivine_lib_sbml::NS_LAYOUT.1;

    // 1. The package declaration: the canonical URL bound in scope, else the C8B enable sequence.
    let declared = root
        .element()
        .namespaces_in_scope()
        .into_iter()
        .any(|(_, binding)| binding.is_some_and(|binding| binding.uri() == uri));
    let mut package_enabled = false;
    if !declared {
        op_enable_package(document, "layout", Some(false))?;
        package_enabled = true;
        // A document that bound a NON-canonical "layout"-containing URL (the bundled
        // Mukandavire2020 example binds an unpublished one) had its prefix rebound by
        // `activate_package` — the library's own documented behaviour — and may now carry a
        // `required` attribute under the OLD expanded name next to the canonical one, which
        // serialises as a duplicate attribute. The stale one is removed: it is not expressible
        // under the document's bindings any more, and keeping it would write invalid XML (D61
        // records the finding).
        let canonical_required = attribute_qname(root.element(), "required", Some(uri))?;
        for name in root
            .element()
            .attributes()
            .keys()
            .cloned()
            .collect::<Vec<_>>()
        {
            let is_stale_layout_required = name.local_name_str() == "required"
                && name != canonical_required
                && name.namespace().is_some_and(|namespace| {
                    let url = namespace.uri();
                    url == uri || url.contains("layout")
                });
            if is_stale_layout_required {
                root.element().remove_attribute(&name);
            }
        }
    }

    // 2. The containers: listOfLayouts → layout → dimensions. (The generated ids are collected
    //    BEFORE anything is created, so a fresh id never collides with an existing one.)
    let mut used_ids = used_layout_ids(root);
    let list_of_layouts = match find_list_of_layouts(root) {
        Some(existing) => existing,
        None => {
            let model = root
                .child_elements()
                .into_iter()
                .find(|child| child.tag_name() == "model")
                .ok_or_else(|| {
                    EditError::invalid(
                        "the document has no <model> element to carry the layout content",
                    )
                })?;
            create_layout_child(&model, "listOfLayouts")?
        }
    };
    let layout = match layout_child(&list_of_layouts, "layout") {
        Some(existing) => existing,
        None => {
            let created = create_layout_child(&list_of_layouts, "layout")?;
            // Rule layout-20305: a Layout carries the required attribute layout:id.
            let id = fresh_glyph_id("layout", "saved", &mut used_ids);
            let id_name = attribute_qname(created.element(), "id", Some(uri))?;
            created
                .element()
                .set_attribute_checked(id_name, id)
                .map_err(|error| {
                    EditError::internal(format!("the layout id could not be written: {error}"))
                })?;
            created
        }
    };
    let dimensions = match layout_child(&layout, "dimensions") {
        Some(existing) => existing,
        None => create_layout_child(&layout, "dimensions")?,
    };

    // 3. The glyphs. Two passes: species and compartment glyphs FIRST (a reaction glyph's
    //    required species-reference glyph must name a species glyph that exists by then), then
    //    the reactions.
    let mut glyphs_updated = 0usize;
    let mut glyphs_created = 0usize;
    let mut reference_glyphs_created = 0usize;
    let mut species_glyph_id: Option<String> = None;

    // An existing species glyph of the document (for a reaction glyph's required reference when
    // the payload itself brings no species).
    if let Some(list_of_species) = layout_child(&layout, "listOfSpeciesGlyphs") {
        if let Some(existing) = list_of_species
            .child_elements()
            .into_iter()
            .find(|glyph| is_layout_element(glyph, "speciesGlyph"))
        {
            species_glyph_id = layout_attribute(&existing, "id").map(|(_, value)| value);
        }
    }

    for kind in [
        LayoutNodeKind::Species,
        LayoutNodeKind::Compartment,
        LayoutNodeKind::Reaction,
    ] {
        for node in nodes.iter().filter(|node| node.kind == kind) {
            let (list_name, glyph_name, ref_attribute) = kind.glyph_shape();
            let container = ensure_list_container(&layout, list_name, Some(uri))?;
            let existing = container.child_elements().into_iter().find(|glyph| {
                is_layout_element(glyph, glyph_name)
                    && layout_attribute(glyph, ref_attribute)
                        .is_some_and(|(_, value)| value == node.ref_id)
            });
            match existing {
                Some(glyph) => {
                    // UPDATE: the stored extent stays; only the position is written.
                    let (width, height) = glyph_size(&glyph).unwrap_or(kind.default_size());
                    set_glyph_position(&glyph, node.x - width / 2.0, node.y - height / 2.0)?;
                    glyphs_updated += 1;
                    if kind == LayoutNodeKind::Species && species_glyph_id.is_none() {
                        species_glyph_id = layout_attribute(&glyph, "id").map(|(_, value)| value);
                    }
                }
                None => {
                    // CREATE: a fresh id, the default extent, the position as centre minus
                    // half the extent.
                    let id = fresh_glyph_id(kind.id_prefix(), &node.ref_id, &mut used_ids);
                    let (width, height) = kind.default_size();
                    let glyph = create_layout_child(&container, glyph_name)?;
                    let id_name = attribute_qname(glyph.element(), "id", Some(uri))?;
                    glyph
                        .element()
                        .set_attribute_checked(id_name, id.clone())
                        .map_err(|error| {
                            EditError::internal(format!(
                                "the glyph id could not be written: {error}"
                            ))
                        })?;
                    let ref_name = attribute_qname(glyph.element(), ref_attribute, Some(uri))?;
                    glyph
                        .element()
                        .set_attribute_checked(ref_name, &node.ref_id)
                        .map_err(|error| {
                            EditError::internal(format!(
                                "the glyph reference could not be written: {error}"
                            ))
                        })?;
                    set_glyph_position(&glyph, node.x - width / 2.0, node.y - height / 2.0)?;
                    let bounding_box = layout_child(&glyph, "boundingBox").ok_or_else(|| {
                        EditError::internal("the fresh glyph lost its bounding box")
                    })?;
                    let dims = create_layout_child(&bounding_box, "dimensions")?;
                    let width_name = attribute_qname(dims.element(), "width", Some(uri))?;
                    let height_name = attribute_qname(dims.element(), "height", Some(uri))?;
                    for (name, value) in [(width_name, width), (height_name, height)] {
                        dims.element()
                            .set_attribute_checked(name, format_layout_number(value))
                            .map_err(|error| {
                                EditError::internal(format!(
                                    "the glyph dimensions could not be written: {error}"
                                ))
                            })?;
                    }
                    glyphs_created += 1;
                    if kind == LayoutNodeKind::Species {
                        species_glyph_id.get_or_insert(id);
                    }
                    if kind == LayoutNodeKind::Reaction {
                        // The library's content model REQUIRES a species-reference glyph list
                        // on a reaction glyph (its REQUIRED_CHILDREN table — recorded in
                        // API-FINDINGS.md, C10-2), and a species-reference glyph requires
                        // `layout:speciesGlyph` naming an existing species glyph.
                        let Some(reference_target) = species_glyph_id.clone() else {
                            return Err(EditError::value(
                                "the layout package's content model requires every reaction \
                                     glyph to carry a species-reference glyph naming an existing \
                                     species glyph, and this model has no species to reference — \
                                     the reaction positions cannot be stored",
                            ));
                        };
                        let srg_list = ensure_list_container(
                            &glyph,
                            "listOfSpeciesReferenceGlyphs",
                            Some(uri),
                        )?;
                        let srg_id = fresh_glyph_id("srg", &node.ref_id, &mut used_ids);
                        let srg = create_layout_child(&srg_list, "speciesReferenceGlyph")?;
                        let srg_id_name = attribute_qname(srg.element(), "id", Some(uri))?;
                        let species_glyph_name =
                            attribute_qname(srg.element(), "speciesGlyph", Some(uri))?;
                        for (name, value) in [
                            (srg_id_name, srg_id),
                            (species_glyph_name, reference_target),
                        ] {
                            srg.element()
                                .set_attribute_checked(name, &value)
                                .map_err(|error| {
                                    EditError::internal(format!(
                                        "the species-reference glyph could not be written: \
                                             {error}"
                                    ))
                                })?;
                        }
                        reference_glyphs_created += 1;
                    }
                }
            }
        }
    }

    // 4. The layout's `<dimensions>`: the extent of every glyph box in the layout, padded — the
    //    rule layout-20315 wants exactly one Dimensions and the required-attribute table wants
    //    width and height on it; covering the glyphs keeps the stored canvas honest about what it
    //    holds.
    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    for glyph_kind in [
        LayoutNodeKind::Species,
        LayoutNodeKind::Reaction,
        LayoutNodeKind::Compartment,
    ] {
        let (list_name, _, _) = glyph_kind.glyph_shape();
        if let Some(container) = layout_child(&layout, list_name) {
            for glyph in container.child_elements() {
                let Some((x, y)) = layout_child(&glyph, "boundingBox")
                    .and_then(|box_element| layout_child(&box_element, "position"))
                    .and_then(|position| {
                        let x = layout_attribute(&position, "x")?.1.parse::<f64>().ok()?;
                        let y = layout_attribute(&position, "y")?.1.parse::<f64>().ok()?;
                        Some((x, y))
                    })
                else {
                    continue;
                };
                let (width, height) = glyph_size(&glyph).unwrap_or((0.0, 0.0));
                min_x = min_x.min(x);
                min_y = min_y.min(y);
                max_x = max_x.max(x + width);
                max_y = max_y.max(y + height);
            }
        }
    }
    if max_x > min_x && max_y > min_y {
        let padding = 40.0;
        let width = ((max_x - min_x) + 2.0 * padding).ceil();
        let height = ((max_y - min_y) + 2.0 * padding).ceil();
        for local in ["width", "height"] {
            let value = if local == "width" { width } else { height };
            let name = match layout_attribute(&dimensions, local) {
                Some((existing_name, _)) => existing_name,
                None => attribute_qname(dimensions.element(), local, Some(uri))?,
            };
            dimensions
                .element()
                .set_attribute_checked(name, format_layout_number(value))
                .map_err(|error| {
                    EditError::internal(format!(
                        "the layout dimensions could not be written: {error}"
                    ))
                })?;
        }
    }

    Ok(json!({
        "kind": "done",
        "packageEnabled": package_enabled,
        "glyphsUpdated": glyphs_updated,
        "glyphsCreated": glyphs_created,
        "speciesReferenceGlyphsCreated": reference_glyphs_created,
    }))
}

/* -------------------------------------------------------------------------------------------- */

/** The core of `editApply`, without any wasm type in its signature (so the worker's Node tests
 *  and any future host-side use share one code path). Applies ONE operation to the document text
 *  and answers a JSON envelope: `{"xml": <the new document text>, "result": <the operation's
 *  result: kind/path/renamed>}`. */
pub fn apply_edit(text: &str, request_json: &str) -> Result<String, EditError> {
    let request: Value = serde_json::from_str(request_json).map_err(|error| {
        EditError::invalid(format!("the edit request is not valid JSON: {error}"))
    })?;
    let request = parse_request(&request)?;
    let document = Sbml::read_str(text)
        .map_err(|error| EditError::internal(format!("the document could not be read: {error}")))?;
    let root: XmlElement = document.xml_element().clone();
    let result = match request {
        EditRequest::SetAttribute {
            path,
            name,
            value,
            value_type,
            ns,
        } => {
            op_set_attribute(
                &root,
                &path,
                &name,
                &value,
                value_type.as_deref(),
                ns.as_deref(),
            )?;
            json!({ "kind": "done" })
        }
        EditRequest::ClearAttribute { path, name, ns } => {
            op_clear_attribute(&root, &path, &name, ns.as_deref())?;
            json!({ "kind": "done" })
        }
        EditRequest::Create { parent_path, item } => {
            op_create(&root, parent_path.as_deref(), &item)?
        }
        EditRequest::Remove { path } => {
            op_remove(&root, &path)?;
            json!({ "kind": "done" })
        }
        EditRequest::Duplicate { path } => op_duplicate(&root, &path)?,
        EditRequest::Move { path, new_index } => {
            // The move answers the element's NEW structural path (task C10.3.1): reordering
            // changes the index the path carries, and the UI re-routes the selection to the
            // moved element through it (the stale-selection guard of spec section 4.4).
            let element = resolve_path(&root, &path)?;
            op_move(&root, &path, new_index)?;
            json!({ "kind": "moved", "path": structural_path(&element) })
        }
        EditRequest::SetMath {
            path,
            field,
            infix_text,
        } => {
            op_set_math(&root, &path, &field, &infix_text)?;
            json!({ "kind": "done" })
        }
        EditRequest::SetNotes { path, xhtml } => {
            op_set_notes(&root, &path, &xhtml)?;
            json!({ "kind": "done" })
        }
        EditRequest::SetAnnotation { path, xml } => {
            op_set_annotation(&root, &path, &xml)?;
            json!({ "kind": "done" })
        }
        EditRequest::AnnotationQualifier {
            path,
            action,
            namespace_uri,
            qualifier,
            resource,
        } => {
            op_annotation_qualifier(
                &root,
                &path,
                &action,
                &namespace_uri,
                &qualifier,
                resource.as_deref(),
            )?;
            json!({ "kind": "done" })
        }
        EditRequest::EnablePackage { package, required } => {
            op_enable_package(&document, &package, required)?
        }
        EditRequest::SaveLayoutPositions { nodes } => {
            op_save_layout_positions(&document, &root, &nodes)?
        }
    };
    let xml = document.to_xml_string().map_err(|error| {
        EditError::internal(format!("the document could not be written: {error}"))
    })?;
    Ok(json!({ "xml": xml, "result": result }).to_string())
}

/** The blank Level 3 Version 2 document of spec section 8 F-EDIT "New model": a blank L3V2
 *  document WITH a model and one compartment (the binding layer's `createBlank` yields the empty
 *  root; this is the document the app's New menu item opens). It validates cleanly — the unit
 *  test `tests/workerEdits.test.ts` pins that. */
#[wasm_bindgen(js_name = createBlankModelXml)]
pub fn create_blank_model_xml() -> Result<String, JsValue> {
    let document = Sbml::default();
    let text = document
        .to_xml_string()
        .map_err(|error| edit_error_js(&EditError::internal(error.to_string())))?;
    let with_model = unwrap_edit_xml(apply_edit(
        &text,
        &json!({
            "op": "create",
            "kind": "model",
            "initial": { "id": "model_1" },
        })
        .to_string(),
    )?)?;
    let root: XmlElement = Sbml::read_str(&with_model)
        .map_err(|error| EditError::internal(error.to_string()))?
        .into();
    let model = root
        .child_elements()
        .into_iter()
        .find(|child| child.tag_name() == "model")
        .ok_or_else(|| EditError::internal("the created document has no <model>"))?;
    let with_compartment = unwrap_edit_xml(apply_edit(
        &with_model,
        &json!({
            "op": "create",
            "parentPath": structural_path(&model),
            "item": {
                "listName": "listOfCompartments",
                "kind": "compartment",
                "initial": { "id": "compartment_1", "constant": "true" },
            },
        })
        .to_string(),
    )?)?;
    Ok(with_compartment)
}

/** Pulls the new document text out of the `apply_edit` envelope. */
fn unwrap_edit_xml(envelope: String) -> Result<String, EditError> {
    let parsed: Value = serde_json::from_str(&envelope)
        .map_err(|error| EditError::internal(format!("the edit envelope is broken: {error}")))?;
    parsed
        .get("xml")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| EditError::internal("the edit envelope carries no \"xml\""))
}

/** Applies one edit request to the document text and answers the JSON envelope
 *  `{"xml": <new document text>, "result": ...}` (see {@link apply_edit}).
 *
 *  The failure is thrown as a plain object `{ name: "SbmlEditError", kind, message }`; the
 *  worker's `rethrowEditError` maps the kind onto the protocol's error classes. */
#[wasm_bindgen(js_name = editApply)]
pub fn edit_apply(text: &str, request_json: &str) -> Result<String, JsValue> {
    Ok(apply_edit(text, request_json)?)
}

/** The formula-syntax check of the infix editor (task C5): parses `text` with the library's
 *  `math::infix` parser — the same parser `setMath` uses — and answers the JSON envelope
 *  `{"errors": [{"start", "end", "message"}]}`, empty when the text parses. This is a DIAGNOSTIC,
 *  never a transaction: it needs no open document (it parses into a throwaway probe document),
 *  and syntax errors are DATA, not failures — the editor underlines them.
 *
 *  The spans are **UTF-16 code-unit offsets into `text`**, converted from the parser's UTF-8 byte
 *  spans exactly like the binding layer's `MathNode.parseInfix` does (task A3): start inclusive,
 *  end exclusive, widened to character boundaries. They slice the JavaScript string the editor
 *  holds, which is what CodeMirror underlines with. */
#[wasm_bindgen(js_name = checkMathSyntax)]
pub fn check_math_syntax(text: &str) -> Result<String, JsValue> {
    Ok(check_infix(text)?)
}

/** The core of {@link check_math_syntax} without any wasm type in its signature, so the worker's
 *  Node tests share the code path. */
pub fn check_infix(text: &str) -> Result<String, EditError> {
    // The probe document: the parser builds its tree in the document it is given, and a
    // diagnostic throwaway needs only a well-formed one.
    let document = biodivine_lib_sbml::xml::Document::parse_string("<infixProbe/>")
        .map_err(|error| EditError::internal(format!("the probe document failed: {error}")))?;
    let errors = match infix::parse(&document, text) {
        Ok(_) => Vec::new(),
        Err(found) => found
            .iter()
            .map(|error| {
                let (start, end) = byte_span_to_js_offsets(text, error.start(), error.end());
                json!({ "start": start, "end": end, "message": error.message() })
            })
            .collect(),
    };
    Ok(json!({ "errors": errors }).to_string())
}

/// The largest character-boundary offset at or before `byte` (clamped to the text length).
fn boundary_at_or_before(text: &str, byte: usize) -> usize {
    let mut byte = byte.min(text.len());
    while byte > 0 && !text.is_char_boundary(byte) {
        byte -= 1;
    }
    byte
}

/// The smallest character-boundary offset at or after `byte` (clamped to the text length).
fn boundary_at_or_after(text: &str, byte: usize) -> usize {
    let mut byte = byte.min(text.len());
    while byte < text.len() && !text.is_char_boundary(byte) {
        byte += 1;
    }
    byte
}

/// The number of UTF-16 code units before character-boundary offset `byte`.
fn js_offset_of(text: &str, byte: usize) -> usize {
    let mut units = 0;
    for (index, character) in text.char_indices() {
        if index >= byte {
            break;
        }
        units += character.len_utf16();
    }
    units
}

/// Converts the parser's UTF-8 byte span into the UTF-16 code-unit offsets a JavaScript editor
/// underlines with (the task A3 rule: widen to whole characters, then count units).
fn byte_span_to_js_offsets(text: &str, start: usize, end: usize) -> (usize, usize) {
    let start = boundary_at_or_before(text, start);
    let end = boundary_at_or_after(text, end);
    (js_offset_of(text, start), js_offset_of(text, end))
}

/** Builds the thrown error object: `{ name: "SbmlEditError", kind, message }`. */
fn edit_error_js(error: &EditError) -> JsValue {
    let object = js_sys::Object::new();
    let _ = js_sys::Reflect::set(&object, &"name".into(), &JsValue::from_str("SbmlEditError"));
    let _ = js_sys::Reflect::set(
        &object,
        &"kind".into(),
        &JsValue::from_str(error.kind.as_str()),
    );
    let _ = js_sys::Reflect::set(
        &object,
        &"message".into(),
        &JsValue::from_str(&error.message),
    );
    object.into()
}
