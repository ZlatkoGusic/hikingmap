// ViaPeak — Cloudflare R2 Track Storage Adapter (0 external deps)
import {
  MAX_TRACK_BYTES,
  buildTrackR2Key,
  isValidSha256,
  isValidTrackR2Key,
  makeStorageError,
  utf8ByteLength
} from './storage-rules.js';

const R2_DELETE_CHUNK = 500;

const CONTENT_TYPES = Object.freeze({
  geojson: 'application/geo+json; charset=utf-8',
  gpx: 'application/gpx+xml; charset=utf-8'
});

function assertR2Binding(r2, method) {
  if (!r2 || typeof r2[method] !== 'function') {
    throw makeStorageError('R2_UNAVAILABLE', `Missing R2 binding method: ${method}`);
  }
}

export async function putTrackFile(r2, userId, trackId, format, body, meta = {}) {
  assertR2Binding(r2, 'put');
  const key = buildTrackR2Key(userId, trackId, format);
  if (body === null || body === undefined) {
    throw makeStorageError('INVALID_INPUT', 'Track payload is required');
  }
  const sizeBytes = utf8ByteLength(body);
  if (sizeBytes <= 0) {
    throw makeStorageError('INVALID_INPUT', 'Track payload cannot be empty');
  }
  if (sizeBytes > MAX_TRACK_BYTES) {
    throw makeStorageError(
      'PAYLOAD_TOO_LARGE',
      `Track payload exceeds ${MAX_TRACK_BYTES} bytes`
    );
  }

  const contentType = CONTENT_TYPES[format];
  const customMetadata = {
    userId,
    trackId,
    format,
    sizeBytes: String(sizeBytes)
  };
  if (meta && meta.sha256 !== undefined && meta.sha256 !== null) {
    if (!isValidSha256(meta.sha256)) {
      throw makeStorageError('INVALID_INPUT', 'Invalid track sha256 metadata');
    }
    customMetadata.sha256 = meta.sha256.toLowerCase();
  }

  await r2.put(key, body, {
    httpMetadata: { contentType },
    customMetadata
  });

  return { key, format, sizeBytes, contentType };
}

export async function getTrackFile(r2, key) {
  assertR2Binding(r2, 'get');
  if (!isValidTrackR2Key(key)) {
    throw makeStorageError('INVALID_INPUT', 'Invalid R2 track key');
  }
  return r2.get(key);
}

export async function deleteTrackFiles(r2, keys) {
  if (!Array.isArray(keys) || keys.length === 0) {
    return { deleted: 0 };
  }
  assertR2Binding(r2, 'delete');

  const unique = [];
  const seen = new Set();
  for (const rawKey of keys) {
    if (!isValidTrackR2Key(rawKey)) {
      throw makeStorageError('INVALID_INPUT', 'Invalid R2 track key in delete batch');
    }
    if (!seen.has(rawKey)) {
      seen.add(rawKey);
      unique.push(rawKey);
    }
  }

  for (let i = 0; i < unique.length; i += R2_DELETE_CHUNK) {
    await r2.delete(unique.slice(i, i + R2_DELETE_CHUNK));
  }
  return { deleted: unique.length };
}
