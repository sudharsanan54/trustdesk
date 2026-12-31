import type { Config } from '@react-router/dev/config';

export default {
  // The Cloudflare plugin needs this on. Pages listed below are still served as files.
  ssr: true,
  prerender: ['/', '/status', '/sign-in', '/two-step', '/companies'],
} satisfies Config;
