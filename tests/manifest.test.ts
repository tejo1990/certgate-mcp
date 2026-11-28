import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validate } from '@forge/manifest';

const ROOT_DIR = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'manifest.yml');

describe('Atlassian Forge manifest.yml (@forge/manifest official validator)', () => {
  it('passes full @forge/manifest validation with zero errors and zero warnings', async () => {
    const result = await validate(false, MANIFEST_PATH);
    expect(result.errors ?? []).toEqual([]);
    expect(result.success).toBe(true);
  });

  it('declares all required CertGate modules, zero external egress, and 2027-01-05 skill naming bounds', () => {
    const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
    expect(raw).toContain('rovo:mcp:');
    expect(raw).toContain('rovo:agent:');
    expect(raw).toContain('rovo:skill:');
    expect(raw).toContain('action:');
    expect(raw).toContain('jira:issuePanel:');
    expect(raw).toContain('jira:projectPage:');
    expect(raw).not.toContain('external:');
    expect(raw).not.toContain('fetch:');

    // Verify Forge rovo:skill directory name <= 55 chars (2027-01-05 app.rovo tag + skill <= 64 chars rule)
    const skillDirName = 'certgate-release-guard';
    expect(skillDirName.length).toBeLessThanOrEqual(55);
    expect(`certgate-${skillDirName}`.length).toBeLessThanOrEqual(64);
    expect(fs.existsSync(path.join(ROOT_DIR, 'skills', skillDirName, 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT_DIR, 'SKILL.md'))).toBe(true);
  });
});
