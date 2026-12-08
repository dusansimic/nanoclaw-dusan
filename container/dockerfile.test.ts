import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Guards system packages the agent's own tools shell out to. Dropping one still
// builds; it only fails at runtime, inside the container, on a user's message.
const here = dirname(fileURLToPath(import.meta.url));
// Comment lines are dropped first: Docker skips them even inside a RUN.
const dockerfile = readFileSync(join(here, 'Dockerfile'), 'utf8').replace(/^\s*#.*$/gm, '');

function baseAptPackages(): string[] {
  const block = dockerfile.match(/apt-get install -y --no-install-recommends([^&]*)&&/);
  if (!block) throw new Error('base apt-get install list not found in container/Dockerfile');
  return block[1].split(/[\s\\]+/).filter(Boolean);
}

describe('container/Dockerfile system packages', () => {
  it('installs poppler-utils (pdftoppm), which Claude Code needs to read a PDF', () => {
    expect(baseAptPackages()).toContain('poppler-utils');
  });
});

describe('container/Dockerfile baked source', () => {
  // NANOCLAW_AGENT_SOURCE=image runs the host with no source mounts, so the
  // image itself must carry the agent-runner source and container skills.
  it('copies agent-runner/src to /app/src and skills to /app/skills', () => {
    expect(dockerfile).toMatch(/^COPY agent-runner\/src \/app\/src$/m);
    expect(dockerfile).toMatch(/^COPY skills \/app\/skills$/m);
  });

  it('copies the source after the dependency layers so source edits keep their cache', () => {
    const src = dockerfile.indexOf('COPY agent-runner/src /app/src');
    expect(src).toBeGreaterThan(dockerfile.indexOf('bun install --frozen-lockfile'));
    expect(src).toBeGreaterThan(dockerfile.indexOf('install-cli-tools.sh /tmp/cli-tools.json'));
  });

  it('copies the source before the provenance labels, which must stay last', () => {
    const src = dockerfile.indexOf('COPY skills /app/skills');
    expect(src).toBeGreaterThan(-1);
    expect(src).toBeLessThan(dockerfile.indexOf('ARG AGENT_RUNNER_LOCK_SHA256'));
  });
});
