# afterdelete

[![test](https://github.com/naimatullah32/afterdelete/actions/workflows/test.yml/badge.svg)](https://github.com/naimatullah32/afterdelete/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Find the user data your app forgot to delete.** afterdelete tests account deletion and GDPR erasure in Node.js and MongoDB apps.

Your app says "Your account was deleted". The user record is gone, but their phone number is still in `orders`, their email is still in `activity`, and their photo is still in the upload folder. Nothing crashes, so nobody notices.

![afterdelete reports personal data left in orders, activity and an upload folder after an account was deleted](docs/demo.svg)

- **No code changes needed.** Run it before and after you delete a test account.
- **Read-only.** It never writes to your database and never prints the personal values it finds.
- **Works in CI.** The build fails when someone adds a feature and forgets the delete code.

**Tested on a real app:** [LibreChat v0.8.0 left data in 6 collections, and newer code left none](docs/librechat.md) in the features we tested.

## Contents

[Install](#install) · [Check your app](#check-your-app) · [Use it in your tests](#use-it-in-your-tests) · [Options](#options) · [How it works](#how-it-works) · [Limits](#what-it-cant-see) · [FAQ](#faq) · [Contributing](#contributing)

## Install

You need Node.js 20.19 or newer. Add it to your project straight from GitHub:

```bash
npm install --save-dev github:naimatullah32/afterdelete
```

### Try the demo first

The demo is a small shop with the kind of delete button most apps ship first. It needs MongoDB, which Docker can run for you.

```bash
git clone https://github.com/naimatullah32/afterdelete.git
cd afterdelete
npm install
docker run --rm -d -p 27017:27017 mongo
npm run demo              # the app forgets things: FAIL
npm run demo -- --fixed   # the app after the fix: PASS
```

Set `MONGO_URL` if your MongoDB is not on `localhost:27017`.

## Check your app

Use a **test database** and a **test account**, never production.

1. Sign up in your app and use its main features. Upload a photo, place an order, write a comment.
2. Record where that person's data is:

   ```bash
   npx afterdelete before --mongo mongodb://127.0.0.1:27017/myapp --email test@example.com --dir ./uploads
   ```

3. Delete the account **in your app**, the way a user would.
4. See what is left:

   ```bash
   npx afterdelete after --mongo mongodb://127.0.0.1:27017/myapp
   ```

It exits with 0 when nothing is left, 1 when data was left behind and 2 when it could not run.

## Use it in your tests

```js
import { checkDeletion } from 'afterdelete'

test('deleting an account removes everything', async () => {
  const result = await checkDeletion({
    db,                                  // your MongoDB database
    email: 'test@example.com',
    dirs: ['./uploads'],
    remove: () => api.delete('/me'),     // your own delete
    keep: { invoices: 'tax law, 6 years' },
  })
  assert.equal(result.ok, true, result.text)
})
```

If someone adds a feature next month and forgets the delete code, this test fails, as long as the test account uses that feature.

If your app deletes in the background, add `waitMs: 5000`.

## Options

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

It finds the account by email and collects the values that identify the person: account id, email, name, phone and similar. Then it reads every document and file, before and after, looking for those values at any depth.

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

Bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](ROADMAP.md). For a security problem, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
