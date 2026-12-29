import { renderToReadableStream } from 'react-dom/server';
import { type EntryContext, ServerRouter } from 'react-router';
import { withPolicy } from './policy.ts';

export default async function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
) {
  let failed = false;
  const stream = await renderToReadableStream(
    <ServerRouter context={context} url={request.url} />,
    {
      onError(error) {
        failed = true;
        console.error(error);
      },
    },
  );
  await stream.allReady;
  const html = await new Response(stream).text();
  headers.set('Content-Type', 'text/html; charset=utf-8');
  // The development server adds its own scripts later, so the policy is only for real builds.
  const body = import.meta.env.PROD ? await withPolicy(html) : html;
  return new Response(request.method === 'HEAD' ? null : body, {
    headers,
    status: failed ? 500 : status,
  });
}
