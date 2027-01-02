// LayerFS operations in plain words, by the name LayerFS records. These are the ones a Session's
// journal holds; any other name is shown as it was recorded.
const WORDS: Record<string, string> = {
  'project.init': 'Create project',
  'sandbox.create': 'Start Sandbox',
  'sandbox.close': 'Close Sandbox',
  'workspace.mount': 'Mount Workspace',
  'workspace.unmount': 'Unmount Workspace',
  'workspace.exec': 'Run command',
  'workspace.exec_cancel': 'Stop command',
  'workspace.commit': 'Save version',
  'branch.fork': 'Fork Branch',
  'branch.merge': 'Merge Branches',
  'branch.publish': 'Publish Branch',
  'file.write': 'Write files',
  'file.edit': 'Edit files',
  'file.apply': 'Apply file changes',
  'file.mkdir': 'Make folder',
  'file.rm': 'Delete files',
  'file.mv': 'Move files',
  'file.cp': 'Copy files',
}

/** The words for an operation, to be translated; null when LayerFS recorded a name not known here. */
export const operationWords = (name: string): string | null => WORDS[name.replace(/^fs\./, 'file.')] ?? null
