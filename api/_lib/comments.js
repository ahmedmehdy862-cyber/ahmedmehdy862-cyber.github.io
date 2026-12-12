'use strict';
const { createHash, randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { kv } = require('./store');
const INDEX = 'portfolio:comments:v1:index';
const RECORDS = 'portfolio:comments:v1:records';
const RATE = 'portfolio:comments:v1:rate:';
const CAPACITY = 500;
const PHOTO_MAX = 16 * 1024;
const RELS = new Set(['client', 'collaborator', 'friend', 'supporter']);
const LINK = /(?:https?:|www\.|(?:mailto|ftp):|(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})(?=$|[^\p{L}\p{N}-])|(?:\d{1,3}\.){3}\d{1,3})/iu;
const ADD = `
  local i = redis.call('INCR', KEYS[3])
  if i == 1 then redis.call('EXPIRE', KEYS[3], ARGV[1]) end
  if i > tonumber(ARGV[2]) then return -1 end
  local g = redis.call('INCR', KEYS[4])
  if g == 1 then redis.call('EXPIRE', KEYS[4], 3600) end
  if g > 80 then return -1 end
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return -2 end
  redis.call('HSET', KEYS[2], ARGV[4], ARGV[5])
  redis.call('ZADD', KEYS[1], ARGV[6], ARGV[4])
  return 1`;
const REMOVE = `
  local n = redis.call('ZREM', KEYS[1], ARGV[1])
  redis.call('HDEL', KEYS[2], ARGV[1])
  return n`;
const LIST = `
  local ids = redis.call('ZREVRANGE', KEYS[1], ARGV[1], ARGV[2])
  local out = {}
  for _,id in ipairs(ids) do
    local v = redis.call('HGET', KEYS[2], id)
    if v then out[#out+1] = v end
  end
  return out`;
function problem(status, message) { const e = new Error(message); e.status = status; return e; }
function value(v, max) {
  if (typeof v !== 'string') return '';
  const text = v.trim();
  return text && !LINK.test(text.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')) && text.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text) ? text : '';
}
async function photo(input) {
  if (input == null || input === '') return null;
  if (typeof input !== 'string' || input.length > 98304 || input.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input)) throw problem(400, 'Invalid photo.');
  try {
    const img = sharp(Buffer.from(input, 'base64'), { limitInputPixels: 1024 * 1024, failOn: 'warning' });
    const meta = await img.metadata();
    if (!['jpeg','png','webp'].includes(meta.format) || (meta.pages || 1) > 1) throw new Error('Not a still raster image');
    const small = img.rotate().resize(144,144,{fit:'cover',withoutEnlargement:true});
    for (const q of [76,56,38]) {
      const b = await small.clone().webp({quality:q}).toBuffer();
      if (b.length <= PHOTO_MAX) return b.toString('base64');
    }
  } catch (e) { throw problem(400, 'Could not read the photo. Use JPG, PNG or WebP.'); }
  throw problem(400, 'Photo is too large.');
}
async function add(input, ip) {
  const name = value(input.name, 80), text = value(input.text, 1000);
  const role = value(input.role, 80), relation = input.relation;
  if (!name || !role || !text || !RELS.has(relation)) throw problem(400, 'Use plain text without links, and fill the required fields.');
  const item = { id: randomUUID(), name, role, relation, text, date: new Date().toISOString() };
  const image = await photo(input.photo);
  if (image) item.photo = image;
  const fingerprint = createHash('sha256').update(String(ip)).digest('hex');
  const r = await kv.command(['EVAL', ADD, 4, INDEX, RECORDS, RATE + fingerprint, RATE + 'global', 900, 5, CAPACITY, item.id, JSON.stringify(item), Date.now()]);
  if (r === -1) throw problem(429, 'Too many comments. Try again later.');
  if (r === -2) throw problem(503, 'Comments are full.');
  if (r !== 1) throw problem(503, 'Could not save comment.');
  return item;
}
async function list(rawOffset) {
  const offset = Number(rawOffset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= CAPACITY) throw problem(400, 'Invalid comment page.');
  const size = 12;
  const entries = await kv.command(['EVAL', LIST, 2, INDEX, RECORDS, offset, offset + size]);
  return { items: entries.slice(0, size).map((item) => JSON.parse(item)), next: entries.length > size ? offset + size : null };
}
async function remove(id) {
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw problem(400, 'Invalid comment ID.');
  return Boolean(await kv.command(['EVAL', REMOVE, 2, INDEX, RECORDS, id]));
}
module.exports = { add, list, remove };
