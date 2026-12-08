/**
 * `NANOCLAW_AGENT_SOURCE=image`: the agent image holds /app/src and
 * /app/skills, so composition must not mount them — and the mount policy must
 * still accept the resulting spec.
 */
import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./project-doc-compose.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./project-doc-compose.js')>()),
  composeGroupProjectDoc: vi.fn(),
}));
vi.mock('./log.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
}));
vi.mock('./config.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./config.js')>()),
  AGENT_SOURCE: 'image',
}));

import { DATA_DIR, GROUPS_DIR, INSTALL_SLUG } from './config.js';
import type { ContainerConfig } from './container-config.js';
import { buildMounts, toMountSpecs } from './container-runner.js';
import { mountPolicy } from './drivers/index.js';
import { GROUP_FOLDER_LABEL, validateSpec, type SessionSpec } from './drivers/types.js';
import type { AgentGroup, Session } from './types.js';

const GROUP_ID = 'ag-image-source';
const FOLDER = 'image-source';
const SESSION_ID = 'sess-image-source';

const agentGroup = { id: GROUP_ID, name: 'Image Source', folder: FOLDER } as AgentGroup;
const session = { id: SESSION_ID, agent_group_id: GROUP_ID, agent_provider: null } as Session;
const containerConfig = {
  mcpServers: {},
  packages: { apt: [], npm: [] },
  additionalMounts: [],
  skills: [],
} as unknown as ContainerConfig;

const groupDir = path.resolve(GROUPS_DIR, FOLDER);
const sessionDir = path.join(DATA_DIR, 'v2-sessions', GROUP_ID, SESSION_ID);

beforeAll(() => {
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.mkdirSync(path.join(DATA_DIR, 'v2-sessions', GROUP_ID, '.claude-shared'), { recursive: true });
  fs.mkdirSync(path.join(groupDir, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(groupDir, 'container.json'), '{}');
  fs.writeFileSync(path.join(groupDir, 'CLAUDE.md'), '# composed\n');
});

afterAll(() => {
  fs.rmSync(groupDir, { recursive: true, force: true });
  fs.rmSync(path.join(DATA_DIR, 'v2-sessions', GROUP_ID), { recursive: true, force: true });
});

describe('buildMounts with NANOCLAW_AGENT_SOURCE=image', () => {
  it('does not mount the runner source or the skills', async () => {
    const mounts = await buildMounts(agentGroup, session, containerConfig, 'claude', {});
    const paths = mounts.map((m) => m.containerPath);
    expect(paths).not.toContain('/app/src');
    expect(paths).not.toContain('/app/skills');
    expect(paths).toContain('/workspace');
  });

  it('still passes the mount policy', async () => {
    const mounts = await buildMounts(agentGroup, session, containerConfig, 'claude', {});
    const spec: SessionSpec = {
      key: { installSlug: INSTALL_SLUG, agentGroupId: GROUP_ID, sessionId: SESSION_ID },
      labels: { [GROUP_FOLDER_LABEL]: FOLDER },
      containers: [{ role: 'agent', image: 'nanoclaw-agent:test', env: {}, mounts: toMountSpecs(mounts, GROUP_ID) }],
      network: 'shared-private',
      networkAccess: { endpoint: 'localhost', target: { kind: 'host' } },
      hardening: 'standard',
      resources: {},
      runtimeTier: 'container',
      stopGraceSeconds: 1,
    };
    expect(() => validateSpec(spec, mountPolicy())).not.toThrow();
  });
});
