import type { DesignDocConfiguration } from './types.d.ts';

/**
 * Pass this design document to configureDatabase to enable Client.merge.
 * Keep the handler as standalone JavaScript for CouchDB's query server.
 */
export const mergeDesignDoc = {
  name: 'davenport',
  views: [],
  updates: {
    merge: `function (doc, req) {
      if (!doc) {
        return [null, { code: 404, json: { error: 'not_found', reason: 'missing' } }];
      }

      var patch;
      try {
        patch = JSON.parse(req.body);
      } catch (error) {
        patch = null;
      }
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return [null, { code: 400, json: { error: 'bad_request', reason: 'Expected a JSON object.' } }];
      }

      var keys = Object.keys(patch);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        if (key.charAt(0) === '_') {
          return [null, { code: 400, json: { error: 'bad_request', reason: 'Cannot merge reserved fields.' } }];
        }
        doc[key] = patch[key];
      }
      return [doc, { json: doc }];
    }`,
  },
} satisfies DesignDocConfiguration;
