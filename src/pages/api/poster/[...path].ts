import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { LIBRARY_ROOT } from '../../../lib/db';

export const GET: APIRoute = ({ request }) => {
  let dirPath: string;
  try {
    dirPath = path.resolve(decodeURIComponent(new URL(request.url).pathname.slice('/api/poster'.length)));
  } catch {
    return new Response('Invalid path', { status: 400 });
  }
  const posterPath = path.join(dirPath, 'poster.png');

  if (dirPath !== LIBRARY_ROOT && !dirPath.startsWith(LIBRARY_ROOT + path.sep)) {
    return new Response('Access denied', { status: 403 });
  }

  let data: Buffer;
  try {
    data = fs.readFileSync(posterPath);
  } catch {
    return new Response('Not found', { status: 404 });
  }

  return new Response(data, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
