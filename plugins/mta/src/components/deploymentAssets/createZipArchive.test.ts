import { strFromU8, unzipSync } from 'fflate';
import { createZipArchive, type ZipEntry } from './createZipArchive';
// The gallery renders this fixture, so the archive test proves the bytes of the
// files a reviewer can see in the browser.
import { renderAssetFixture } from '../../../dev/fixtures/deploymentAssets';

/** Reads the archive back the way a member's unzip tool would. */
async function unzip(blob: Blob): Promise<Record<string, string>> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return Object.fromEntries(
    Object.entries(files).map(([name, data]) => [name, strFromU8(data)]),
  );
}

describe('createZipArchive', () => {
  it('keeps every name and byte of nested, Unicode and dotted paths', async () => {
    const folder = 'example-app-deployment-assets';
    const entries: ZipEntry[] = [
      ...renderAssetFixture(
        'example-app',
        'https://github.com/konveyor/example-applications.git',
      ).map(asset => ({
        path: `${folder}/${asset.path}`,
        content: asset.content,
      })),
      { path: `${folder}/docs/部署说明.md`, content: '部署资产说明\n' },
      { path: `${folder}/日本語/ファイル.txt`, content: '設定ファイル\n' },
      { path: `${folder}/.github/release notes..md`, content: 'café\r\n' },
      { path: `${folder}/empty.txt`, content: '' },
    ];
    const blob = createZipArchive(entries);

    expect(blob.type).toBe('application/zip');
    expect(await unzip(blob)).toEqual(
      Object.fromEntries(entries.map(entry => [entry.path, entry.content])),
    );
  });

  it('allows names that differ only in case', async () => {
    const entries = [
      { path: 'README.md', content: 'a' },
      { path: 'readme.md', content: 'b' },
    ];
    expect(Object.keys(await unzip(createZipArchive(entries)))).toEqual([
      'README.md',
      'readme.md',
    ]);
  });

  it.each([
    ['a parent segment', '../outside.txt'],
    ['a nested parent segment', 'folder/../../outside.txt'],
    ['a leading slash', '/etc/passwd'],
    ['a drive letter', 'C:/Windows/file.txt'],
    ['a drive-relative path', 'C:file.txt'],
    ['a lowercase drive letter', 'c:x'],
    ['a backslash', 'folder\\..\\outside.txt'],
    ['an empty segment', 'folder//file.txt'],
    ['a current-directory segment', 'folder/./file.txt'],
    ['a trailing slash', 'folder/'],
    ['an empty name', ''],
    ['a NUL character', 'folder/a.yaml\u0000.txt'],
    ['a tab', 'folder/a\tb.yaml'],
    ['a delete character', 'folder/a\u007fb.yaml'],
  ])('rejects %s', (_description, path) => {
    expect(() =>
      createZipArchive([
        { path: 'folder/safe.txt', content: 'x' },
        { path, content: 'x' },
      ]),
    ).toThrow(`The file "${path}" has a path that is not safe to extract.`);
  });

  it('rejects a repeated path instead of keeping only the last file', () => {
    expect(() =>
      createZipArchive([
        { path: 'folder/app.yaml', content: 'first' },
        { path: 'folder/other.yaml', content: 'other' },
        { path: 'folder/app.yaml', content: 'second' },
      ]),
    ).toThrow('More than one file is named "folder/app.yaml".');
  });

  it('replaces a library error with a plain message and keeps the original', () => {
    let thrown: unknown;
    try {
      // fflate rejects a name longer than the 65,535 bytes a ZIP header holds.
      createZipArchive([{ path: 'a'.repeat(65536), content: 'x' }]);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe(
      'The ZIP file could not be created. You can commit the files to a repository instead.',
    );
    expect((thrown as Error).cause).toEqual(new Error('filename too long'));
  });
});
