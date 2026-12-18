// Undo/Redo history manager with snapshot coalescing for drags/inputs/wiring

export class HistoryManager {
  constructor(maxDepth = 100) {
    this.maxDepth = maxDepth;
    this.undoStack = [];
    this.redoStack = [];
    this._transactionBase = null;
    this._transactionLabel = '';
  }

  clear() {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this._transactionBase = null;
    this._transactionLabel = '';
  }

  snapshot(project) {
    return JSON.stringify(project);
  }

  beginTransaction(project, label = '编辑') {
    if (this._transactionBase !== null) return;
    this._transactionBase = this.snapshot(project);
    this._transactionLabel = label;
  }

  commitTransaction(project) {
    if (this._transactionBase === null) return false;
    const after = this.snapshot(project);
    if (after !== this._transactionBase) {
      this.undoStack.push({ label: this._transactionLabel, json: this._transactionBase });
      if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
      this.redoStack.length = 0;
      this._transactionBase = null;
      this._transactionLabel = '';
      return true;
    }
    this._transactionBase = null;
    this._transactionLabel = '';
    return false;
  }

  cancelTransaction() {
    const base = this._transactionBase;
    this._transactionBase = null;
    this._transactionLabel = '';
    return base ? JSON.parse(base) : null;
  }

  pushBefore(project, label = '编辑') {
    // If inside a drag/input transaction, ignore intermediate pushes so the whole gesture is 1 step
    if (this._transactionBase !== null) return;
    const json = this.snapshot(project);
    this.undoStack.push({ label, json });
    if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo(currentProject) {
    if (this._transactionBase !== null) {
      this.commitTransaction(currentProject);
    }
    if (this.undoStack.length === 0) return null;
    const entry = this.undoStack.pop();
    this.redoStack.push({ label: entry.label, json: this.snapshot(currentProject) });
    return { project: JSON.parse(entry.json), label: entry.label };
  }

  redo(currentProject) {
    if (this._transactionBase !== null) {
      this.commitTransaction(currentProject);
    }
    if (this.redoStack.length === 0) return null;
    const entry = this.redoStack.pop();
    this.undoStack.push({ label: entry.label, json: this.snapshot(currentProject) });
    return { project: JSON.parse(entry.json), label: entry.label };
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  lastUndoLabel() {
    return this.undoStack.length ? this.undoStack[this.undoStack.length - 1].label : '';
  }

  lastRedoLabel() {
    return this.redoStack.length ? this.redoStack[this.redoStack.length - 1].label : '';
  }
}
