import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Client, { configureDatabase, CouchDoc, mergeDesignDoc } from '../src/index.ts';

interface Item extends CouchDoc {
  name: string;
  quantity: number;
}

const url = 'http://localhost:5984';
const client = new Client<Item>(url, 'items');
const designUrl = `${url}/items/_design/davenport`;
const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('Davenport.merge', () => {
  it('installs the update handler without replacing existing views or unrelated updates', async () => {
    const existing = {
      _id: '_design/davenport',
      _rev: '1-old',
      views: { all: { map: 'function(doc) { emit(doc._id, null); }' } },
      updates: { other: 'function(doc, req) { return [doc, "ok"]; }' },
    };
    vi.stubGlobal('fetch', fetchMock);
    fetchMock
      .mockResolvedValueOnce(Response.json({ version: '3.4.2' }))
      .mockResolvedValueOnce(new Response(null, { status: 412 }))
      .mockResolvedValueOnce(Response.json(existing))
      .mockResolvedValueOnce(Response.json({ ok: true }));

    await configureDatabase(url, { name: 'items', designDocs: [mergeDesignDoc] });

    const [target, request] = fetchMock.mock.calls[3];
    expect(target).toBe(designUrl);
    expect(request?.method).toBe('PUT');
    expect(JSON.parse(request?.body as string)).toEqual({
      ...existing,
      updates: { ...existing.updates, merge: expect.any(String) },
    });
  });

  it('checks the handler, sends just the patch, and returns the saved revision', async () => {
    const doc = { _id: 'a/b?#', _rev: '1-old', name: 'box', quantity: 5 };
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(Response.json(mergeDesignDoc)).mockImplementationOnce(async (_, options) => {
      const update = runInNewContext(`(${mergeDesignDoc.updates.merge})`);
      const [updated, response] = update({ ...doc }, { body: options?.body });
      expect(updated).toEqual({ ...doc, quantity: 0 });
      return Response.json(response.json, { status: 201, headers: { 'X-Couch-Update-NewRev': '2-new' } });
    });

    const merged = await client.merge(doc._id, { quantity: 0 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, designUrl, expect.objectContaining({ method: 'GET' }));
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${designUrl}/_update/merge/a%2Fb%3F%23`,
      expect.objectContaining({ method: 'PUT', body: '{"quantity":0}' }),
    );
    expect(merged).toEqual({ ...doc, _rev: '2-new', quantity: 0 });
  });

  it('does not send a patch when the design document lacks the merge handler', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(Response.json({ views: {} }));
    await expect(client.merge('item', { name: 'box' })).rejects.toThrow('mergeDesignDoc');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('propagates a CouchDB conflict without retrying the update', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock
      .mockResolvedValueOnce(Response.json(mergeDesignDoc))
      .mockResolvedValueOnce(Response.json({ error: 'conflict' }, { status: 409 }));
    await expect(client.merge('item', { quantity: 2 })).rejects.toMatchObject({ isDavenport: true, status: 409 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not return a stale revision when CORS hides the new revision header', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock
      .mockResolvedValueOnce(Response.json(mergeDesignDoc))
      .mockResolvedValueOnce(Response.json({ _id: 'item', _rev: '1-old', quantity: 2 }, { status: 201 }));
    const result = await client.merge('item', { quantity: 2 });
    expect(result).toEqual({ _id: 'item', quantity: 2 });
  });

  it('preserves CouchDB errors when the design document is unavailable', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(new Response('missing', { status: 404 }));
    await expect(client.merge('item', { quantity: 2 })).rejects.toMatchObject({
      isDavenport: true,
      status: 404,
      body: 'missing',
      message: expect.stringContaining('mergeDesignDoc'),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to create missing documents or change reserved fields in the update handler', () => {
    const update = runInNewContext(`(${mergeDesignDoc.updates.merge})`);
    expect(update(null, { body: '{}' })).toEqual([null, expect.objectContaining({ code: 404 })]);
    for (const body of ['{"_id":"other"}', '{"_rev":"2-wrong"}', '{"_deleted":true}', 'null', '[]']) {
      expect(update({ _id: 'item' }, { body })).toEqual([null, expect.objectContaining({ code: 400 })]);
    }
  });
});
