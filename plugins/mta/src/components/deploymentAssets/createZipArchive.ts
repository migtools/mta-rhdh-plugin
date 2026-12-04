import { strToU8, zipSync } from 'fflate';

export interface ZipEntry {
  path: string;
  content: string;
}

/**
 * fflate writes names as given. Reject one that could place a file outside the
 * folder the member extracts into: a backslash, a leading slash or drive
 * letter, or an empty, "." or ".." segment. Also reject control characters:
 * extractors cut a name at NUL, so the file could land on another one.
 */
function isSafePath(path: string): boolean {
  return (
    !path.includes('\\') &&
    !/^[A-Za-z]:/.test(path) &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(path) &&
    path.split('/').every(part => part !== '' && part !== '.' && part !== '..')
  );
}

/** Packages files as a ZIP archive. Every error it throws is member-facing. */
export function createZipArchive(entries: ZipEntry[]): Blob {
  const paths = new Set<string>();
  for (const { path } of entries) {
    if (!isSafePath(path)) {
      throw new Error(
        `The file "${path}" has a path that is not safe to extract.`,
      );
    }
    // fflate takes an object keyed by path, which would keep only the last file.
    if (paths.has(path)) {
      throw new Error(`More than one file is named "${path}".`);
    }
    paths.add(path);
  }
  try {
    const archive = zipSync(
      Object.fromEntries(
        entries.map(entry => [entry.path, strToU8(entry.content)]),
      ),
    );
    return new Blob([archive], { type: 'application/zip' });
  } catch (error) {
    // The dialog shows only the message; the original error stays on cause.
    throw new Error(
      'The ZIP file could not be created. You can commit the files to a repository instead.',
      { cause: error },
    );
  }
}
