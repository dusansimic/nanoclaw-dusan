import { describe, expect, it, vi } from 'vitest';

vi.mock('./env.js', () => ({ readEnvFile: () => ({}) }));

import { parseAgentSource, parseHostProjectRoot } from './config.js';

describe('NANOCLAW_AGENT_SOURCE', () => {
  it('defaults to mount', () => {
    expect(parseAgentSource('')).toBe('mount');
  });
  it('accepts mount and image', () => {
    expect(parseAgentSource('mount')).toBe('mount');
    expect(parseAgentSource(' Image ')).toBe('image');
  });
  it('fails fast on an unknown value', () => {
    expect(() => parseAgentSource('baked')).toThrow(/NANOCLAW_AGENT_SOURCE/);
  });
});

describe('NANOCLAW_HOST_PROJECT_ROOT', () => {
  it('is undefined when unset', () => {
    expect(parseHostProjectRoot('')).toBeUndefined();
  });
  it('accepts an absolute path', () => {
    expect(parseHostProjectRoot('/srv/state')).toBe('/srv/state');
  });
  it('rejects a relative path', () => {
    expect(() => parseHostProjectRoot('state/here')).toThrow(/absolute/);
  });
});
