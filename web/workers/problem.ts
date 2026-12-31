const titles: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  503: 'Service Unavailable',
};

/** The same error format as the API. */
export function problem(status: number, detail: string): Response {
  const reference = crypto.randomUUID().slice(0, 8);
  if (status >= 500)
    console.error(JSON.stringify({ message: 'request failed', status, reference, detail }));
  return Response.json(
    { title: titles[status], status, detail, reference },
    {
      status,
      headers: {
        'content-type': 'application/problem+json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    },
  );
}
