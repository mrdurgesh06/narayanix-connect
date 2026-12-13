-- Run against the existing NarayaniX Connect database before deploying.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID('dbo.nrx_con_certificate','U') IS NULL OR OBJECT_ID('dbo.nrx_con_migrations_history','U') IS NULL
    THROW 51000, 'Check database and existing certificate migrations first.', 1;
IF COL_LENGTH('dbo.nrx_con_certificate','CompanyLogo') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD CompanyLogo nvarchar(240) NULL;
IF COL_LENGTH('dbo.nrx_con_certificate','Signature') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD Signature nvarchar(240) NULL;
IF NOT EXISTS (SELECT 1 FROM dbo.nrx_con_migrations_history WHERE MigrationId=N'20261213112932_CertificateAssetsStorage')
    INSERT dbo.nrx_con_migrations_history(MigrationId,ProductVersion)
    VALUES(N'20261213112932_CertificateAssetsStorage',N'8.0.11');
COMMIT;
SELECT DB_NAME() AS CurrentDatabase, name, max_length FROM sys.columns
WHERE object_id=OBJECT_ID('dbo.nrx_con_certificate') AND name IN ('CompanyLogo','Signature');
