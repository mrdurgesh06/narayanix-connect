# NarayaniX Connect: deployment checklist (certificate management update)

Nothing here is automatic. Run each step yourself, in this order.

1. **Back up** the Azure SQL database.
2. **Database.** Run `docs/CertificateManagement.sql` in SSMS against the production database (it is idempotent,
   transactional, never drops or recreates anything, and prints verification result sets). The columns
   `CompanyLogo`, `Signature` and the migration `20261213112932_CertificateAssetsStorage` already exist and are
   left alone. Alternative: `dotnet ef database update` from `server/NarayanixConnect.Api`, but only one of the two
   methods, not both.
3. **Azure Blob.** Private container `narayanix-connect`. Set `AzureBlob__ConnectionString` and
   `AzureBlob__Container` in the **API** environment (Render > API service > Environment). Never in a `VITE_` variable.
4. **API.** Deploy the root `Dockerfile` (Render Web Service, Docker). CORS must list the site origin
   (`Cors__AllowedOrigins__0=https://narayanixconnect.in`).
5. **Website.** The React app is in **`client/`** (not `clients/`). Render Static Site: Root Directory `client`,
   Build `npm ci && npm run build`, Publish `dist`, `VITE_API_URL=https://narayanix-connect-1.onrender.com`,
   rewrite `/*` to `/index.html`. `render.yaml` in this folder contains the same settings.
6. **Check.** `node scripts/verify-deploy.mjs https://narayanixconnect.in https://narayanix-connect-1.onrender.com`
7. **First use.** Admin > Certificates > Certificate Settings > "Import earlier saved profiles" (preview, then import;
   `setup/profiles.json` itself is never changed). Then add or check Company Logos, Projects and Authorized
   Signatories. Old certificates with missing images: All Certificates > "Missing images" > Repair images (ids, QR codes
   and links do not change).

See `docs/DEPLOY_RENDER.md` and `docs/DATABASE.md` for details.
