# MOBI E-Commerce

MOBI is a university team project that prototypes a Vietnamese phone storefront. It includes a product catalog, shopping cart, and a product assistant that uses catalog data and store policies to answer questions and compare phones.

## My contribution

I used AI-assisted development tools and focused on manual QA of the product-assistance experience. I tried the feature, checked whether the results matched the expected behavior, and flagged inconsistencies for revision.

## Run the local demo

Use Node.js 22 or 24 and npm.

```powershell
cd backend
npm ci
Copy-Item .env.example .env
npm run seed -- --sample
npm start
```

Open <http://127.0.0.1:5000/index.html>. Use the sample catalog for browsing and comparison. The demo uses an embedded PGlite database. AI provider keys are optional for running the existing offline tests.

The sample accounts and payment actions are for local demonstration. Use cash on delivery to try checkout without configuring a payment provider.

## Evaluation examples

The existing [team test suite](backend/tests/rag.test.js) checks whether the assistant retrieves relevant sources.

| Case | Check |
| --- | --- |
| Ask about warranty and returns for new and used phones | The response mentions warranty and includes a store-policy source. |
| Ask for a phone suitable for gaming | The response references a catalog product. |
| Compare three products in the sample catalog | The response includes a performance comparison and source references. |

Run `npm test` from `backend` to execute the suite. Provider network requests are disabled by the test setup. The checks cover these expected behaviors on sample data.
