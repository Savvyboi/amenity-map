/** GitHub Pages serves the packed data as static files without custom encoding headers. */
export function createPagesDataFetch(dataRoot: URL): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== dataRoot.origin || !url.pathname.startsWith(dataRoot.pathname) || !/\.(?:json|geojson)$/.test(url.pathname)) {
      return fetch(request);
    }

    const geojson = url.pathname.endsWith('.geojson');
    url.pathname += '.gz';
    const response = await fetch(new Request(url, request));
    if (!response.ok || !response.body) return response;
    // Vite preview treats .json.gz and .geojson.gz as precompressed responses.
    if (response.headers.get('Content-Encoding') === 'gzip' && response.headers.get('Content-Type')?.includes('json')) return response;

    const headers = new Headers(response.headers);
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    headers.set('Content-Type', geojson ? 'application/geo+json' : 'application/json');
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip')), {
      status: response.status,
      headers,
    });
  };
}
