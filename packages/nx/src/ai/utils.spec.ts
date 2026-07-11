import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readNxJson } from '../config/configuration';
import { isNxCloudUsed } from '../utils/nx-cloud-utils';
import {
  getAgentRulesWrapped,
  nxMcpTomlHeader,
  nxRulesMarkerCommentEnd,
  nxRulesMarkerCommentStart,
} from './constants';
import { getAgentConfigurations } from './utils';

jest.mock('./clone-ai-config-repo', () => ({
  getAiConfigRepoPath: jest.fn(() => {
    throw new Error('AI config repository is unavailable');
  }),
}));

describe('AI agent configuration', () => {
  let workspaceRoot: string;

  beforeEach(() => {
    workspaceRoot = mkdtempSync(join(tmpdir(), 'nx-ai-utils-'));
  });

  afterEach(() => {
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  function writeWorkspaceFile(path: string, content: string): void {
    const filePath = join(workspaceRoot, path);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content);
  }

  function configureCodexMcp(): void {
    writeWorkspaceFile('.codex/config.toml', nxMcpTomlHeader);
  }

  function writeGeneratorGitignoreEntries(): void {
    writeWorkspaceFile(
      '.gitignore',
      ['.nx/polygraph', '.claude/worktrees', '.claude/settings.local.json'].join(
        '\n'
      )
    );
  }

  it('does not mark a hand-written AGENTS.md as outdated', async () => {
    writeWorkspaceFile('AGENTS.md', '# My agent instructions');
    configureCodexMcp();

    const { fullyConfiguredAgents } = await getAgentConfigurations(
      ['codex'],
      workspaceRoot
    );

    expect(fullyConfiguredAgents).toHaveLength(1);
    expect(fullyConfiguredAgents[0].outdated).toBe(false);
  });

  it('marks stale Nx-managed rules as outdated', async () => {
    writeWorkspaceFile(
      'AGENTS.md',
      `${nxRulesMarkerCommentStart}\nstale rules\n${nxRulesMarkerCommentEnd}`
    );
    configureCodexMcp();
    writeGeneratorGitignoreEntries();

    const { fullyConfiguredAgents } = await getAgentConfigurations(
      ['codex'],
      workspaceRoot
    );

    expect(fullyConfiguredAgents[0].outdated).toBe(true);
  });

  it('does not mark up-to-date Nx-managed rules as outdated', async () => {
    writeWorkspaceFile(
      'AGENTS.md',
      getAgentRulesWrapped({
        writeNxCloudRules: isNxCloudUsed(readNxJson()),
      })
    );
    configureCodexMcp();
    writeGeneratorGitignoreEntries();

    const { fullyConfiguredAgents } = await getAgentConfigurations(
      ['codex'],
      workspaceRoot
    );

    expect(fullyConfiguredAgents[0].outdated).toBe(false);
  });

  it('does not set outdated when the rules file is missing', async () => {
    configureCodexMcp();

    const { partiallyConfiguredAgents } = await getAgentConfigurations(
      ['codex'],
      workspaceRoot
    );

    expect(partiallyConfiguredAgents).toHaveLength(1);
    expect(partiallyConfiguredAgents[0].outdated).toBe(false);
  });

  it(
    'does not set outdated when the rules path cannot be read as a file',
    async () => {
      mkdirSync(join(workspaceRoot, 'AGENTS.md'));
      configureCodexMcp();

      const { fullyConfiguredAgents } = await getAgentConfigurations(
        ['codex'],
        workspaceRoot
      );

      expect(fullyConfiguredAgents).toHaveLength(1);
      expect(fullyConfiguredAgents[0].outdated).toBe(false);
    }
  );

  it('does not mark a hand-written CLAUDE.md as outdated', async () => {
    writeWorkspaceFile('CLAUDE.md', '# My Claude instructions');
    writeWorkspaceFile(
      '.claude/settings.json',
      JSON.stringify({
        enabledPlugins: { 'nx@nx-claude-plugins': true },
      })
    );

    const { fullyConfiguredAgents } = await getAgentConfigurations(
      ['claude'],
      workspaceRoot
    );

    expect(fullyConfiguredAgents).toHaveLength(1);
    expect(fullyConfiguredAgents[0].outdated).toBe(false);
  });
});
