import type { Change } from "./git.ts";

export type FileTreeRow =
  | { kind: "directory"; name: string; depth: number }
  | { kind: "file"; name: string; depth: number; fileIndex: number };

export interface FileTree {
  rows: FileTreeRow[];
  files: Change[];
  /** Visible tree row for each file in keyboard-navigation order. */
  fileRows: number[];
}

interface Directory {
  directories: Map<string, Directory>;
  files: { name: string; change: Change }[];
}

const directory = (): Directory => ({ directories: new Map(), files: [] });
const collator = new Intl.Collator("en", { numeric: true });
const compare = (a: string, b: string) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);

/** Only changed paths; directories first, natural sibling order, worktree before index. */
export function buildFileTree(changes: readonly Change[]): FileTree {
  const root = directory();
  for (const change of changes) {
    const parts = change.path.split("/");
    const name = parts.pop()!;
    let parent = root;
    for (const part of parts) {
      let child = parent.directories.get(part);
      if (!child) parent.directories.set(part, child = directory());
      parent = child;
    }
    parent.files.push({ name, change });
  }

  const tree: FileTree = { rows: [], files: [], fileRows: [] };
  const visit = (parent: Directory, depth: number): void => {
    for (const [name, child] of [...parent.directories].sort(([a], [b]) => compare(a, b))) {
      let label = name;
      let node = child;
      // A directory with files or multiple subdirectories is a meaningful branch.
      while (!node.files.length && node.directories.size === 1) {
        const [part, next] = node.directories.entries().next().value!;
        label += `/${part}`;
        node = next;
      }
      tree.rows.push({ kind: "directory", name: `${label}/`, depth });
      visit(node, depth + 1);
    }
    for (const { name, change } of parent.files.sort((a, b) => compare(a.name, b.name)
      || Number(a.change.id.startsWith("index:")) - Number(b.change.id.startsWith("index:"))
      || compare(a.change.id, b.change.id))) {
      tree.fileRows.push(tree.rows.length);
      tree.rows.push({ kind: "file", name, depth, fileIndex: tree.files.length });
      tree.files.push(change);
    }
  };
  visit(root, 0);
  return tree;
}
