<div align="center">

<img src="assets/logo.svg" width="96" height="96" alt="afterdelete logo">

# afterdelete

**Find the user data your app forgot to delete.**

Tests account deletion and GDPR erasure in Node.js and MongoDB apps.

[![test](https://github.com/naimatullah32/afterdelete/actions/workflows/test.yml/badge.svg)](https://github.com/naimatullah32/afterdelete/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js 20.19 or newer](https://img.shields.io/badge/node-%3E%3D20.19-339933.svg?logo=nodedotjs&logoColor=white)](#install)
[![MongoDB](https://img.shields.io/badge/MongoDB-read--only-47A248.svg?logo=mongodb&logoColor=white)](#how-it-works)

[Install](#install) · [Quick start](#quick-start) · [Tests](#use-it-in-your-tests) · [GitHub Actions](#run-it-in-github-actions) · [Benchmarks](#benchmarks) · [Commands](#command-reference) · [Limits](#what-it-cant-see) · [FAQ](#faq)

</div>

---

Your app says "Your account was deleted". The user record is gone, but their phone number is still in `orders`, their email is still in `activity`, and their photo is still in the upload folder. Nothing crashes, so nobody notices.

<p align="center"><img src="assets/demo.svg" width="720" alt="afterdelete reports personal data left in orders, activity and an upload folder after an account was deleted"></p>

## Why afterdelete?

| | Checking by hand | A test for each collection | **afterdelete** |
| --- | --- | --- | --- |
| Finds data in collections you forgot | Only if you look there | No, you must list them | **Yes, it reads all of them** |
| Finds an email inside a log message | Unlikely | Only if you test for it | **Yes** |
| Checks upload folders | Separately | Separately | **Yes** |
| Catches a feature added next month | No | No | **Yes, if the test account uses it** |
| Tells you what was not tested | No | No | **Yes** |
| Changes your database | Depends | Test data only | **Never** |

## Tested on a real app

[LibreChat](https://github.com/danny-avila/LibreChat) is an open-source chat app built on Node.js and MongoDB. We ran the real server, created an account, used seven features, deleted the account and looked for leftovers.

| Version | The app said | Collections with data left |
| --- | --- | --- |
| v0.8.0 | "User deleted" | **6**, including private memories and prompts |
| Code from 24 December 2026 | "User deleted" | **0** in the features we tested |

[Read the full test and its limits](docs/librechat.md).

## Install

You need Node.js 20.19 or newer. Add it to your project from GitHub:

```bash
npm install --save-dev github:naimatullah32/afterdelete
```

<details>
<summary><b>Try the demo app first</b></summary>

The demo is a small shop with the kind of delete button most apps ship first. Docker can run MongoDB for you.

```bash
git clone https://github.com/naimatullah32/afterdelete.git
cd afterdelete
npm install
docker run --rm -d -p 27017:27017 mongo
npm run demo              # the app forgets things: FAIL
npm run demo -- --fixed   # the app after the fix: PASS
```

Set `MONGO_URL` if your MongoDB is not on `localhost:27017`.

</details>

## Quick start

No code changes are needed. Use a **test database** and a **test account**, never production.

**1. Use your app.** Sign up, then upload a photo, place an order and write a comment.

**2. Record where that person's data is.**

```bash
npx afterdelete before --mongo mongodb://127.0.0.1:27017/myapp --email test@example.com --dir ./uploads
```

**3. Delete the account in your app**, the way a user would.

**4. See what is left.**

```bash
npx afterdelete after --mongo mongodb://127.0.0.1:27017/myapp
```

## Use it in your tests

This example uses Vitest. It also works in Node's own test runner. For Jest, set `NODE_OPTIONS=--experimental-vm-modules`, because afterdelete is an ES module.

```js
import { test, expect } from 'vitest'
import { checkDeletion } from 'afterdelete'

test('deleting an account removes everything', async () => {
  const result = await checkDeletion({
    db,                                  // your MongoDB database
    email: 'test@example.com',
    dirs: ['./uploads'],
    remove: () => api.delete('/me'),     // your own delete
    keep: { invoices: 'tax law, 6 years' },
  })
  expect(result.ok, result.text).toBe(true)
})
```

<details>
<summary><b>All <code>checkDeletion</code> settings</b></summary>

| Setting | What it does |
| --- | --- |
| `db` | A database from the official `mongodb` driver. Required |
| `email` | The test account's email. Required |
| `remove` | Your function that deletes the account. Required |
| `dirs` | Upload folders to check |
| `keep` | Data you keep on purpose, as `{ collection: 'reason' }` |
| `extra` | More values that identify this person |
| `waitMs` | Time to wait after `remove`, for apps that delete in the background |
| `collection` | Where accounts are stored, if it isn't found automatically |
| `emailField` | Field that holds the email. Default: `email` |

The result has `ok`, `left`, `cleaned`, `retained`, `untested` and a printable `text`. With Mongoose, pass `mongoose.connection.db`.

</details>

## Run it in GitHub Actions

Put the test above in your suite and give the job a MongoDB server:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      mongo:
        image: mongo:8
        ports: ["27017:27017"]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
```

The build now fails when a new feature leaves data behind, as long as the test account uses that feature.

## Benchmarks

One scan of a collection with documents of about 600 bytes. A full check runs two scans.

| Documents | Time for one scan | Peak memory |
| ---: | ---: | ---: |
| 1,000 | 0.05 s | 89 MB |
| 10,000 | 0.25 s | 180 MB |
| 100,000 | 2.1 s | 385 MB |
| 500,000 | 10.6 s | 413 MB |

Median of 3 runs with Node.js 22 and MongoDB on the same 2-core 2.8 GHz machine. Run it yourself with `node scripts/benchmark.js 100000`.

## Command reference

```text
afterdelete before --mongo <url> --email <address> [--dir <folder>]
afterdelete after  --mongo <url> [--keep <name=reason>] [--json]
```

It exits with **0** when nothing is left, **1** when data was left behind and **2** when it could not run.

| Option | What it does |
| --- | --- |
| `--mongo <url>` | MongoDB connection string with the database name. Or set `AFTERDELETE_MONGO` |
| `--email <address>` | The test account to follow |
| `--dir <folder>` | Also check an upload folder. Repeatable |
| `--collection <name>` | Where accounts are stored, if it isn't found automatically |
| `--email-field <name>` | Field that holds the email. Default: `email` |
| `--also <value>` | Another value that identifies this person. Repeatable |
| `--keep <name=reason>` | Data you keep on purpose, such as `invoices=tax law`. Repeatable |
| `--json` | Print the result as JSON |
| `--state <file>` | Where `before` saves its notes. Default: `.afterdelete.json` |

The file that `before` saves contains the test account's details. Add `.afterdelete.json` to your `.gitignore`.

## How it works

It finds the account by email and collects the values that identify the person: account id, email, name, phone and similar, plus the file name of their profile photo. Then it reads every document and file, before and after, looking for those values at any depth.

It only reads your database, and it never prints the values it finds.

## What it can't see

- **Features the test account never used.** These are listed as NOT TESTED.
- **Anything outside MongoDB and local folders:** S3, PostgreSQL, Redis, Stripe, email tools, backups and logs elsewhere.
- **Values that were changed:** hashed, encrypted, or a phone number stored in another format. Add known variants with `--also`.
- **Data with no identifier,** such as a comment linked only through a deleted record.
- **Very large databases.** It reads everything, so use a test database.

A PASS means nothing was found in the places tested. It isn't proof of GDPR compliance, and this isn't legal advice.

## FAQ

**Does it work with Mongoose?** Yes. It reads MongoDB directly, so it doesn't matter which library your app uses.

**Does it work with PostgreSQL, MySQL or S3?** Not yet. See the [roadmap](ROADMAP.md).

**Will it delete the leftovers for me?** No. It shows you where they are, and you fix your delete code. An automatic cleaner could remove data you must keep.

**Does Google Play require this?** Google Play requires apps with accounts to [delete the associated user data](https://support.google.com/googleplay/android-developer/answer/13327111) when an account is deleted. It doesn't require this tool, or any other.

**What about data I must keep by law?** Use `--keep` or `keep` with a reason. It is then reported separately and doesn't fail the check.

## Contributing

Bug reports and pull requests are welcome. Good places to start:

- Add a scanner from the [roadmap](ROADMAP.md), such as S3 or PostgreSQL
- Run afterdelete on an open-source app and share what you learn. Report leftovers to that project first
- Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup

For a security problem, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
