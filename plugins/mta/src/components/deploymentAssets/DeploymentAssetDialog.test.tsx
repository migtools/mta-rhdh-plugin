import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strFromU8, unzipSync } from 'fflate';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider } from '@backstage/frontend-test-utils';
import {
  ASSET_BRANCH_NAME,
  deploymentAssetsApiRef,
  type AssetCommitResult,
  type AssetRenderResult,
  type DeploymentAssetApplication,
  type DeploymentAssetsApi,
} from '../../api/deploymentAssets';
import {
  ASSET_FIXTURE_GENERATORS,
  renderAssetFixture,
} from '../../../dev/fixtures/deploymentAssets';
import { DeploymentAssetDialog } from './DeploymentAssetDialog';

const APPLICATION: DeploymentAssetApplication = {
  id: 7,
  name: 'example-app',
  repository: {
    url: 'https://github.com/konveyor/example-applications.git',
  },
};

const sourceFiles: AssetRenderResult = {
  generators: ASSET_FIXTURE_GENERATORS,
  assets: renderAssetFixture('example-app', APPLICATION.repository!.url),
};

function createApi() {
  return {
    renderDeploymentAssets: jest.fn(),
    commitDeploymentAssets: jest.fn(),
    getDeliveredAssets: jest.fn(),
  };
}

type MockApi = ReturnType<typeof createApi>;

function renderDialog({
  api,
  onClose = jest.fn(),
}: {
  api: MockApi;
  onClose?: () => void;
}) {
  const dialog = (open: boolean) => (
    <MemoryRouter>
      <TestApiProvider
        apis={[[deploymentAssetsApiRef, api as unknown as DeploymentAssetsApi]]}
      >
        <DeploymentAssetDialog
          open={open}
          onClose={onClose}
          application={APPLICATION}
        />
      </TestApiProvider>
    </MemoryRouter>
  );
  const { rerender } = render(dialog(true));
  // The findings screen keeps the dialog mounted and toggles `open`, so a
  // reopened dialog is the same component instance as the closed one.
  return { onClose, setOpen: (open: boolean) => rerender(dialog(open)) };
}

/** A response the test settles by hand, after the request it answers. */
interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Older files a cancelled render returns after the newer one settled.
const staleFiles: AssetRenderResult = {
  generators: ASSET_FIXTURE_GENERATORS,
  assets: [{ path: 'stale.yaml', generatorId: 'container', content: 'old' }],
};

const previewReady = () =>
  screen.findByRole('heading', {
    name: `Files (${sourceFiles.assets.length})`,
  });

const file = (path: string) => screen.getByRole('button', { name: path });

const viewer = (path: string) =>
  screen.getByRole('region', { name: `Contents of ${path}` });

describe('DeploymentAssetDialog', () => {
  let api: MockApi;

  beforeEach(() => {
    api = createApi();
    api.renderDeploymentAssets.mockResolvedValue(sourceFiles);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the files for the application and previews the first one', async () => {
    renderDialog({ api });
    expect(
      screen.getByRole('heading', {
        name: 'Deployment assets for example-app',
      }),
    ).toBeInTheDocument();
    // The loading state announces the work while the Hub renders.
    expect(screen.getByText('Preparing files.')).toBeInTheDocument();

    await previewReady();
    expect(api.renderDeploymentAssets).toHaveBeenCalledWith(
      expect.objectContaining({ application: APPLICATION }),
    );
    expect(viewer('Containerfile')).toHaveTextContent(
      'FROM registry.access.redhat.com/ubi9/openjdk-21',
    );
    // The first file takes focus once the files appear.
    expect(file('Containerfile')).toHaveFocus();
    expect(
      screen.getByText('New branch', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText(ASSET_BRANCH_NAME)).toBeInTheDocument();
    expect(
      screen.getByText('konveyor/example-applications'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Download ZIP' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Commit files' }),
    ).toBeInTheDocument();
  });

  /** Captures what the dialog hands to the browser as a download. */
  function captureDownloads() {
    const blobs: Blob[] = [];
    const clicked: HTMLAnchorElement[] = [];
    jest
      .spyOn(URL, 'createObjectURL')
      .mockImplementation((blob: Blob | MediaSource) => {
        blobs.push(blob as Blob);
        return 'blob:deployment-assets';
      });
    jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function capture(this: HTMLAnchorElement) {
        clicked.push(this);
      });
    return { blobs, clicked };
  }

  async function unzip(blob: Blob): Promise<Record<string, string>> {
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    return Object.fromEntries(
      Object.entries(files).map(([name, data]) => [name, strFromU8(data)]),
    );
  }

  it('downloads an archive that holds every rendered file', async () => {
    const user = userEvent.setup();
    const { blobs, clicked } = captureDownloads();

    renderDialog({ api });
    await previewReady();
    await user.click(screen.getByRole('button', { name: 'Download ZIP' }));

    expect(
      await screen.findByRole('heading', { name: 'Archive downloaded' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`${sourceFiles.assets.length} files in`, {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('example-app-deployment-assets.zip'),
    ).toBeInTheDocument();

    expect(blobs).toHaveLength(1);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe('example-app-deployment-assets.zip');
    expect(await unzip(blobs[0])).toEqual(
      Object.fromEntries(
        sourceFiles.assets.map(asset => [
          `example-app-deployment-assets/${asset.path}`,
          asset.content,
        ]),
      ),
    );
  });

  it('reports an unsafe file name instead of delivering the archive', async () => {
    const user = userEvent.setup();
    const { clicked } = captureDownloads();
    api.renderDeploymentAssets.mockResolvedValue({
      generators: ASSET_FIXTURE_GENERATORS,
      assets: [
        {
          path: '../outside.txt',
          generatorId: 'container',
          content: 'x',
        },
      ],
    });
    renderDialog({ api });
    await screen.findByRole('heading', { name: 'Files (1)' });

    await user.click(screen.getByRole('button', { name: 'Download ZIP' }));
    expect(
      screen.getByText('Could not create the archive'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The file "example-app-deployment-assets/../outside.txt" has a path that is not safe to extract.',
      ),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
    expect(
      screen.queryByRole('heading', { name: 'Archive downloaded' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download ZIP' })).toBeEnabled();
  });

  it('reports a ZIP library failure in plain language', async () => {
    const user = userEvent.setup();
    const { clicked } = captureDownloads();
    renderDialog({ api });
    await previewReady();

    // fflate cannot store a date after 2099 and throws its own error.
    jest.spyOn(Date, 'now').mockReturnValue(new Date(2100, 0, 1).getTime());
    await user.click(screen.getByRole('button', { name: 'Download ZIP' }));
    expect(
      screen.getByText('Could not create the archive'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The ZIP file could not be created. You can commit the files to a repository instead.',
      ),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Download ZIP' })).toBeEnabled();
  });

  it('commits to a new branch of the source repository and links to it', async () => {
    const user = userEvent.setup();
    const result: AssetCommitResult = {
      repositoryUrl: APPLICATION.repository!.url,
      branch: ASSET_BRANCH_NAME,
      branchUrl:
        'https://github.com/konveyor/example-applications/tree/mta/deployment-assets',
    };
    api.commitDeploymentAssets.mockResolvedValue(result);
    renderDialog({ api });
    await previewReady();

    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    expect(
      await screen.findByRole('heading', {
        name: `${sourceFiles.assets.length} files committed`,
      }),
    ).toBeInTheDocument();
    expect(api.commitDeploymentAssets).toHaveBeenCalledWith(
      expect.objectContaining({
        application: APPLICATION,
        repository: 'source',
        repositoryUrl: APPLICATION.repository!.url,
      }),
    );
    expect(screen.getByText(ASSET_BRANCH_NAME)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open branch' })).toHaveAttribute(
      'href',
      result.branchUrl,
    );
    expect(
      screen.getByText(
        'The default branch is not changed. Open a pull request in your Git provider to merge it.',
      ),
    ).toBeInTheDocument();
  });

  it('links to the repository when the Hub returns no branch URL', async () => {
    const user = userEvent.setup();
    api.commitDeploymentAssets.mockResolvedValue({
      repositoryUrl: APPLICATION.repository!.url,
      branch: ASSET_BRANCH_NAME,
    });
    renderDialog({ api });
    await previewReady();

    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    // The repository URL is the normalized web URL, without the .git suffix.
    expect(
      await screen.findByRole('link', { name: 'Open repository' }),
    ).toHaveAttribute(
      'href',
      'https://github.com/konveyor/example-applications',
    );
  });

  it('keeps the files and reports a failed commit', async () => {
    const user = userEvent.setup();
    api.commitDeploymentAssets.mockRejectedValue(
      new Error('The repository is read only.'),
    );
    renderDialog({ api });
    await previewReady();

    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    expect(
      await screen.findByText('Could not commit files'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('The repository is read only. Your choices are kept.'),
    ).toBeInTheDocument();
    expect(viewer('Containerfile')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Commit files' })).toBeEnabled();
  });

  it('reports a failed render and retries it', async () => {
    const user = userEvent.setup();
    api.renderDeploymentAssets
      .mockRejectedValueOnce(new Error('The Hub is unavailable.'))
      .mockResolvedValueOnce(sourceFiles);
    renderDialog({ api });

    expect(
      await screen.findByText('Could not prepare deployment assets'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The Hub is unavailable. Your selections are kept when you retry.',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await previewReady();
    expect(api.renderDeploymentAssets).toHaveBeenCalledTimes(2);
  });

  it('explains an empty result and closes', async () => {
    const user = userEvent.setup();
    api.renderDeploymentAssets.mockResolvedValue({
      generators: [],
      assets: [],
    });
    const { onClose } = renderDialog({ api });

    expect(
      await screen.findByText('No deployment assets for this application'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The selected target has no generators that apply to example-app. Ask your migration architect to add generators to the target in MTA.',
      ),
    ).toBeInTheDocument();

    // The dialog header also has a Close button, so take the footer one.
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    await user.click(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalled();
  });

  it('asks for the configuration URL before committing there', async () => {
    const user = userEvent.setup();
    api.commitDeploymentAssets.mockResolvedValue({
      repositoryUrl: 'https://github.com/acme/deploy-config',
      branch: ASSET_BRANCH_NAME,
    });
    renderDialog({ api });
    await previewReady();

    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(
      screen.getByRole('radio', { name: /Separate configuration repository/ }),
    );
    const url = screen.getByRole('textbox', {
      name: 'Configuration repository URL',
    });
    expect(url).toHaveAccessibleDescription(
      'Files are committed to this repository on a new branch',
    );

    // Committing without a usable URL opens the field instead of calling the API.
    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    expect(api.commitDeploymentAssets).not.toHaveBeenCalled();
    expect(url).toHaveAccessibleDescription(
      'Enter a Git repository URL, such as https://github.com/acme/deploy-config',
    );
    await waitFor(() => expect(url).toHaveFocus());

    // A single change event: typing this URL one key at a time makes the test
    // depend on machine speed rather than on the validation it proves.
    fireEvent.change(url, {
      target: { value: 'https://github.com/acme/deploy-config' },
    });
    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    await screen.findByRole('heading', {
      name: `${sourceFiles.assets.length} files committed`,
    });
    expect(api.commitDeploymentAssets).toHaveBeenCalledWith(
      expect.objectContaining({
        repository: 'config',
        repositoryUrl: 'https://github.com/acme/deploy-config',
      }),
    );
    const result = await screen.findByText('acme/deploy-config');
    expect(result).toBeInTheDocument();
  });

  // A host may ignore the abort signal, so a cancelled request can still
  // settle. Each case closes the dialog during render A, reopens it, lets the
  // newer render B finish first, and only then settles A.
  it.each([
    [
      'resolves with older files',
      (a: Deferred<AssetRenderResult>) => a.resolve(staleFiles),
    ],
    [
      'rejects with an ordinary error',
      (a: Deferred<AssetRenderResult>) =>
        a.reject(new Error('The Hub timed out.')),
    ],
  ])(
    'ignores a cancelled render that %s after the dialog reopens',
    async (_, settleStale) => {
      const user = userEvent.setup();
      const stale = deferred<AssetRenderResult>();
      const current = deferred<AssetRenderResult>();
      api.renderDeploymentAssets
        .mockReturnValueOnce(stale.promise)
        .mockReturnValueOnce(current.promise);
      const { setOpen } = renderDialog({ api });

      setOpen(false);
      expect(api.renderDeploymentAssets.mock.calls[0][0].signal.aborted).toBe(
        true,
      );
      setOpen(true);
      expect(api.renderDeploymentAssets).toHaveBeenCalledTimes(2);
      expect(api.renderDeploymentAssets.mock.calls[1][0].signal.aborted).toBe(
        false,
      );

      await act(async () => current.resolve(sourceFiles));
      await previewReady();
      await user.click(file('k8s/base/deployment.yaml'));

      await act(async () => settleStale(stale));
      expect(await previewReady()).toBeInTheDocument();
      expect(viewer('k8s/base/deployment.yaml')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'stale.yaml' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Could not prepare deployment assets'),
      ).not.toBeInTheDocument();
    },
  );

  it('ignores a cancelled render that settles while the reopened render is loading', async () => {
    const stale = deferred<AssetRenderResult>();
    const current = deferred<AssetRenderResult>();
    api.renderDeploymentAssets
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(current.promise);
    const { setOpen } = renderDialog({ api });
    setOpen(false);
    setOpen(true);

    await act(async () => stale.reject(new Error('The Hub timed out.')));
    expect(screen.getByText('Preparing files.')).toBeInTheDocument();
    expect(
      screen.queryByText('Could not prepare deployment assets'),
    ).not.toBeInTheDocument();

    await act(async () => current.resolve(sourceFiles));
    await previewReady();
    expect(viewer('Containerfile')).toBeInTheDocument();
  });

  it.each([
    [
      'resolves',
      (c: Deferred<AssetCommitResult>) =>
        c.resolve({
          repositoryUrl: APPLICATION.repository!.url,
          branch: ASSET_BRANCH_NAME,
        }),
    ],
    [
      'rejects',
      (c: Deferred<AssetCommitResult>) =>
        c.reject(new Error('The repository is read only.')),
    ],
  ])(
    'ignores a cancelled commit that %s after the dialog reopens',
    async (_, settleStale) => {
      const user = userEvent.setup();
      const commit = deferred<AssetCommitResult>();
      api.commitDeploymentAssets.mockReturnValueOnce(commit.promise);
      const { setOpen } = renderDialog({ api });
      await previewReady();
      await user.click(screen.getByRole('button', { name: 'Commit files' }));

      // The dialog blocks its own close while committing, but a host that sets
      // `open` to false still cancels the commit.
      setOpen(false);
      expect(api.commitDeploymentAssets.mock.calls[0][0].signal.aborted).toBe(
        true,
      );
      setOpen(true);
      await previewReady();

      await act(async () => settleStale(commit));
      expect(await previewReady()).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: /files committed/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Could not commit files'),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Commit files' }),
      ).toBeEnabled();
    },
  );

  // An AbortError the dialog did not cause is an ordinary failure: ignoring it
  // would leave the dialog waiting for a result that never comes.
  const hostAbort = (message: string) =>
    Object.assign(new Error(message), { name: 'AbortError' });

  it('reports a render the host aborted on its own and offers Retry', async () => {
    api.renderDeploymentAssets.mockRejectedValueOnce(
      hostAbort('The Hub cancelled the render.'),
    );
    renderDialog({ api });

    expect(
      await screen.findByText('Could not prepare deployment assets'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'The Hub cancelled the render. Your selections are kept when you retry.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
  });

  it('reports a commit the host aborted on its own and lets the member leave', async () => {
    const user = userEvent.setup();
    api.commitDeploymentAssets.mockRejectedValueOnce(
      hostAbort('The Hub cancelled the commit.'),
    );
    const { onClose } = renderDialog({ api });
    await previewReady();

    await user.click(screen.getByRole('button', { name: 'Commit files' }));
    expect(
      await screen.findByText('Could not commit files'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Commit files' })).toBeEnabled();
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    expect(onClose).toHaveBeenCalled();
  });
});
