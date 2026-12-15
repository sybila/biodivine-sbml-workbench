/**
 * The type declaration of `cytoscape-fcose` (task C7): the package ships no types of its own, so
 * the declaration states the one fact the app needs — the default export is a Cytoscape
 * extension (`cytoscape.Ext`), registered with `cytoscape.use(...)`. The layout's option shape is
 * the fcose option bag; the app passes a small, documented set (decision D38).
 */
declare module 'cytoscape-fcose' {
  import type cytoscape from 'cytoscape';
  const fcose: cytoscape.Ext;
  export default fcose;
}
