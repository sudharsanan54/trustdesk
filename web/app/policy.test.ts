import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { withPolicy } from './policy.ts';

test('allows the inline scripts in the page and nothing else', async () => {
  const code = 'window.a = "$& é";';
  const html = await withPolicy(
    `<html><head></head><body><script>${code}</script><script src="/a.js"></script></body></html>`,
  );
  const hash = createHash('sha256').update(code).digest('base64');
  expect(html).toContain(`script-src 'self' 'sha256-${hash}';`);
  expect(html).not.toContain('unsafe');
  expect(html.match(/sha256-/g)).toHaveLength(1);
  expect(html.indexOf('http-equiv')).toBeLessThan(html.indexOf('<script'));
});

test('refuses a page it cannot protect', async () => {
  await expect(withPolicy('<p>No head</p>')).rejects.toThrow('no <head>');
});
