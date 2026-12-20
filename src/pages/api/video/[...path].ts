import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { LIBRARY_ROOT } from '../../../lib/db';

function mimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4':  'video/mp4',
    '.webm': 'video/webm',
    '.mkv':  'video/x-matroska',
    '.mov':  'video/quicktime',
    '.avi':  'video/x-msvideo',
    '.m4v':  'video/mp4',
    '.flv':  'video/x-flv',
    '.wmv':  'video/x-ms-wmv',
    '.ts':   'video/mp2t',
  };
  return map[ext] ?? 'application/octet-stream';
}

function nodeToWebStream(nodeStream: NodeJS.ReadableStream): ReadableStream<Uint8Array> {
  // Respect slow download clients without buffering an entire lesson on the server.
  return Readable.toWeb(nodeStream as Readable, {
    strategy: { highWaterMark: 64 * 1024, size: (chunk: Uint8Array) => chunk.byteLength },
  }) as ReadableStream<Uint8Array>;
}

export const GET: APIRoute = ({ request }) => {
  // Decode the original URL once: router params may retain escaped reserved characters such as #.
  let filePath: string;
  try {
    filePath = path.resolve(decodeURIComponent(new URL(request.url).pathname.slice('/api/video'.length)));
  } catch {
    return new Response('Invalid path', { status: 400 });
  }

  // Reject any path that escapes the library root
  if (!filePath.startsWith(LIBRARY_ROOT + path.sep)) {
    return new Response('Access denied', { status: 403 });
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!stat.isFile()) {
    return new Response('Not a file', { status: 400 });
  }

  const fileSize = stat.size;
  const mime = mimeType(filePath);
  const rangeHeader = request.headers.get('range');

  if (!rangeHeader) {
    const stream = fs.createReadStream(filePath);
    return new Response(nodeToWebStream(stream), {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(fileSize),
        'Accept-Ranges': 'bytes',
      },
    });
  }

  // Parse "bytes=start-end"
  const [, rangeValue] = rangeHeader.split('=');
  const [startStr, endStr] = rangeValue.split('-');
  const start = parseInt(startStr, 10);
  const end = endStr ? parseInt(endStr, 10) : fileSize - 1;

  if (isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
    return new Response('Range Not Satisfiable', {
      status: 416,
      headers: { 'Content-Range': `bytes */${fileSize}` },
    });
  }

  const chunkSize = end - start + 1;
  const stream = fs.createReadStream(filePath, { start, end });

  return new Response(nodeToWebStream(stream), {
    status: 206,
    headers: {
      'Content-Type': mime,
      'Content-Length': String(chunkSize),
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
    },
  });
};
