/** The node with this id, wherever the app has put it in the layout. */
export function node(tree, id) {
  if (!tree || typeof tree !== "object") return null;
  if (tree.id === id) return tree;
  for (const child of Array.isArray(tree.children) ? tree.children : []) {
    const found = node(child, id);
    if (found) return found;
  }
  return null;
}
