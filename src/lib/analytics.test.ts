import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('location', { origin: 'https://sickday-beta.activationlabs.au' });
const { parseStack } = await import('./analytics');

describe('parseStack', () => {
  it('parses V8 stacks, crashing frame last', () => {
    const f = parseStack(
      'TypeError: x is undefined\n    at assess (https://sickday-beta.activationlabs.au/assets/index-abc.js:1:200)\n    at https://cdn.example.com/lib.js:5:6',
    );
    expect(f).toHaveLength(2);
    expect(f[1]).toMatchObject({ function: 'assess', lineno: 1, colno: 200, in_app: true });
    expect(f[0]).toMatchObject({ function: '?', filename: 'https://cdn.example.com/lib.js', in_app: false });
  });

  it('parses Safari / Firefox stacks', () => {
    const f = parseStack('save@https://sickday-beta.activationlabs.au/assets/index.js:2:30\n@https://x.test/a.js:1:1');
    expect(f.at(-1)).toMatchObject({ function: 'save', lineno: 2, colno: 30 });
  });

  it('handles a missing stack', () => expect(parseStack(undefined)).toEqual([]));
});
