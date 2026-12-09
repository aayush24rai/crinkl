// showSaveFilePicker (File System Access API) is in Chrome and Edge but not in
// TypeScript's DOM types. Only the parts the yearly archive uses.
interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

interface Window {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}
