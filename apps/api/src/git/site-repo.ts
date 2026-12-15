import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import {
  SITE_CONTENT_FORMAT,
  normalizeContentSlug,
  type SiteContentType,
} from '@estudemarxismo/shared';
import { parseMdxDocument } from './serializer.js';

const execFileAsync = promisify(execFile);

export interface SiteContentSummary {
  type: SiteContentType;
  slug: string;
  title: string;
  relativePath: string;
  data: Record<string, unknown>;
}

export interface SiteContentEntry extends SiteContentSummary {
  bodyMdx: string;
  raw: string;
}

export interface SiteRepoOptions {
  repoPath: string;
  remoteUrl: string;
  baseBranch?: string;
  getAuthToken?: () => Promise<string>;
}

export interface CommitBranchOptions {
  branchName: string;
  relativePath: string;
  fileContent: string;
  commitMessage: string;
  authorName: string;
  authorEmail: string;
  runAstroCheck?: boolean;
}

function withTokenInHttpsUrl(remoteUrl: string, token?: string): string {
  if (!token || !remoteUrl.startsWith('https://')) {
    return remoteUrl;
  }
  const url = new URL(remoteUrl);
  url.username = 'x-access-token';
  url.password = token;
  return url.toString();
}

function collectFilesRecursive(dir: string, extensions: string[]): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, extensions));
    } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function extractTitle(data: Record<string, unknown>, fallbackSlug: string): string {
  const candidate = data.titulo ?? data.termo ?? data.title;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : fallbackSlug;
}

export class SiteRepoService {
  readonly repoPath: string;
  readonly remoteUrl: string;
  readonly baseBranch: string;
  private readonly getAuthToken?: () => Promise<string>;

  constructor(options: SiteRepoOptions) {
    this.repoPath = options.repoPath;
    this.remoteUrl = options.remoteUrl;
    this.baseBranch = options.baseBranch ?? 'main';
    this.getAuthToken = options.getAuthToken;
  }

  private async runGit(args: string[], cwd = this.repoPath): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout.trim();
  }

  async sync(): Promise<{ headSha: string }> {
    const token = this.getAuthToken ? await this.getAuthToken() : undefined;
    const authRemote = withTokenInHttpsUrl(this.remoteUrl, token);

    if (!existsSync(join(this.repoPath, '.git'))) {
      mkdirSync(dirname(this.repoPath), { recursive: true });
      await this.runGit(['clone', '--branch', this.baseBranch, authRemote, this.repoPath], dirname(this.repoPath));
      if (token) {
        // Nunca persiste o token efêmero em .git/config
        await this.runGit(['remote', 'set-url', 'origin', this.remoteUrl]);
      }
    } else {
      await this.runGit(['fetch', authRemote, this.baseBranch]);
      await this.runGit(['checkout', this.baseBranch]);
      await this.runGit(['reset', '--hard', 'FETCH_HEAD']);
    }

    const headSha = await this.runGit(['rev-parse', 'HEAD']);
    return { headSha };
  }

  listContent(type: SiteContentType): SiteContentSummary[] {
    const collectionDir = join(this.repoPath, 'src', 'content', type);
    const extensions = SITE_CONTENT_FORMAT[type] === 'json' ? ['.json'] : ['.mdx', '.md'];
    const files = collectFilesRecursive(collectionDir, extensions);

    const entries: SiteContentSummary[] = [];
    for (const filePath of files) {
      const entryRel = relative(collectionDir, filePath).replace(/\\/g, '/');
      const slug = normalizeContentSlug(entryRel);
      const raw = readFileSync(filePath, 'utf-8');

      let data: Record<string, unknown>;
      if (SITE_CONTENT_FORMAT[type] === 'json') {
        data = JSON.parse(raw) as Record<string, unknown>;
      } else {
        data = parseMdxDocument(raw).data;
      }

      entries.push({
        type,
        slug,
        title: extractTitle(data, slug),
        relativePath: relative(this.repoPath, filePath).replace(/\\/g, '/'),
        data,
      });
    }

    return entries.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  getContent(type: SiteContentType, slug: string): SiteContentEntry | null {
    const summary = this.listContent(type).find((item) => item.slug === slug);
    if (!summary) return null;

    const fullPath = join(this.repoPath, summary.relativePath);
    const raw = readFileSync(fullPath, 'utf-8');
    const bodyMdx = SITE_CONTENT_FORMAT[type] === 'mdx' ? parseMdxDocument(raw).body : '';

    return {
      ...summary,
      bodyMdx,
      raw,
    };
  }

  async commitAndPushBranch(options: CommitBranchOptions): Promise<{ commitSha: string; branchName: string }> {
    if (!existsSync(join(this.repoPath, '.git'))) {
      await this.sync();
    }

    const worktreeDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-wt-'));
    try {
      await this.runGit(['worktree', 'add', '-B', options.branchName, worktreeDir, this.baseBranch]);

      const targetFullPath = join(worktreeDir, options.relativePath);
      mkdirSync(dirname(targetFullPath), { recursive: true });
      writeFileSync(targetFullPath, options.fileContent, 'utf-8');

      if (options.runAstroCheck) {
        await execFileAsync('npx', ['astro', 'check'], { cwd: worktreeDir });
      }

      await this.runGit(['add', options.relativePath], worktreeDir);
      await this.runGit(
        [
          '-c',
          `user.name=${options.authorName}`,
          '-c',
          `user.email=${options.authorEmail}`,
          'commit',
          '-m',
          options.commitMessage,
        ],
        worktreeDir,
      );

      const commitSha = await this.runGit(['rev-parse', 'HEAD'], worktreeDir);
      const token = this.getAuthToken ? await this.getAuthToken() : undefined;
      const authRemote = withTokenInHttpsUrl(this.remoteUrl, token);

      await this.runGit(
        ['push', '--force-with-lease', authRemote, `HEAD:refs/heads/${options.branchName}`],
        worktreeDir,
      );

      return { commitSha, branchName: options.branchName };
    } finally {
      try {
        await this.runGit(['worktree', 'remove', '--force', worktreeDir]);
      } catch {
        // Fallback se o worktree já tiver sido limpo ou não criado
      }
      rmSync(worktreeDir, { recursive: true, force: true });
    }
  }
}
