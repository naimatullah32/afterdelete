# Contributing

You need Node 20.19 or newer and a MongoDB server.

    docker run --rm -d -p 27017:27017 mongo
    npm install
    npm test
    npm run demo

Set `MONGO_URL` if MongoDB is somewhere else.

Three rules:

- afterdelete never writes to a user's database.
- Reports never print emails, names or ids.
- Every bug fix comes with a test that fails without it.

Good first contributions: an S3 folder scanner, a PostgreSQL scanner, or a test run on an open-source app.
