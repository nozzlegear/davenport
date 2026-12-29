# Davenport

Davenport is a CouchDB client for simplifying common tasks like get, list, create, update and delete. It comes complete with full TypeScript definitions.

## Installing

You can install Davenport with either npm or [Yarn](https://yarnpkg.com):

```bash
npm install davenport --save

# Or use Yarn
yarn add davenport
```

## Importing

Davenport is a pure ESM module. It can be imported via ES6-style default import syntax:

```js
import Client from 'davenport';
```

### Using Davenport in the browser

Davenport can be used in the browser via a bundler like Vite. It uses the native `fetch` API for all requests.

Make sure your CouchDB installation is [configured to allow cross-origin resource sharing (CORS)](https://wiki.apache.org/couchdb/CORS), otherwise Davenport won't be able to connect!

![Enable CORS](https://i.imgur.com/E63QDdh.jpg)

## Async/await and promises

All Davenport functions are implemented as async/awaitable promises. You'll need Node.js v4 and above to use Davenport, as Node v3 and below don't support the generators needed for async/await.

Because async/await implements a promise-like interface in ES6, you can use the functions in this library in two different ways:

With async/await:

```js
//1. async/await
const foo = await client.get(id);

//Do something with the object
```

With promises:

```js
const foo = client.get(id).then((shop) => {
  //Do something with the object.
});
```

Both methods are supported and the results won't differ. The only difference is an `await`ed method will throw an error if the method fails, where a promise would just fail silently unless you use `.catch`.

For the sake of being concise, all examples in this doc will use async/await.

## Client vs configureDatabase

Davenport exports a `configureDatabase` function that can help you create a database, add indexes, set up design documents with views, and then returns a client ready to interact with that database. It will also check that your CouchDB server is at least version 2.0, which is required for many of the functions used by Davenport.

```js
// Configure the database with an index on the 'foo' object property, and a view that lists all foos greater than 5.
const designDoc = {
    name: "list",
    views: [{
        name: "only-foos-greater-than-5",
        map: function (doc: TestObject) {
            if (doc.foo > 5) {
                emit(doc._id, doc);
            }
        }.toString(),
        reduce: "_count"
    }]
}

const client = await configureDatabase(DB_URL, {
    name: "my-foo-database",
    designDocs: [designDoc]
})
```

You don't need to use the `configureDatabase` function to interact with your database, though. If you have no need for setting up design docs or indexes, just instantiate a new `Client` while passing in a database URL and database name.

```js
import Client from 'davenport';

const client = new Client(DB_URL, 'my-foo-database');
```

## Merging partial documents

Use `merge(id, changes)` to update an existing document without fetching it first or supplying a revision.
Install the [CouchDB update function](https://docs.couchdb.org/en/stable/ddocs/ddocs.html#update-functions) once with an account that can write design documents:

```js
import { configureDatabase, mergeDesignDoc } from 'davenport';

const client = await configureDatabase(DB_URL, {
  name: 'my-foo-database',
  designDocs: [mergeDesignDoc],
});

const { id } = await client.post({ foo: 1, bar: 2 });
const updated = await client.merge(id, { foo: 3 });
// updated.foo is 3 and updated.bar is still 2.
```

Any client for that database can now call `merge`. It checks `_design/davenport` for the installed handler before
sending only the supplied fields. Each field replaces the entire previous value, including nested objects and arrays.
Missing documents return a 404 error. Fields starting with `_`, including `_id` and `_rev`, are reserved.

The returned document includes the new `_rev` when the client can read CouchDB's `X-Couch-Update-NewRev` response header.
For cross-origin browser requests, expose that header through CORS. Otherwise Davenport omits `_rev` to avoid returning
the previous revision.

## Typescript declarations

Using TypeScript? The TypeScript compiler will automatically pull in Davenport definitions for you when you install Davenport, **as long as you're using TypeScript 2+**.

Pass your `CouchDoc` extending interface to the `configureDatabase` and `new Client` functions to get full TypeScript support for all client methods:

```ts
import Client, { CouchDoc } from 'davenport';

interface Foo extends CouchDoc {
  foo: number;
  bar: number;
}

const client = new Client<Foo>(DB_URL, 'my-foo-database');
const myFoo = await client.get(id);

// TypeScript automatically knows that variable `myFoo` is a Foo object.
```
