BEGIN TRANSACTION;
GO

IF NOT EXISTS (
    SELECT * FROM [nrx_con_migrations_history]
    WHERE [MigrationId] = N'20261213112932_CertificateAssetsStorage'
)
BEGIN
    ALTER TABLE [nrx_con_certificate] ADD [CompanyLogo] nvarchar(240) NULL;
END;
GO

IF NOT EXISTS (
    SELECT * FROM [nrx_con_migrations_history]
    WHERE [MigrationId] = N'20261213112932_CertificateAssetsStorage'
)
BEGIN
    ALTER TABLE [nrx_con_certificate] ADD [Signature] nvarchar(240) NULL;
END;
GO

IF NOT EXISTS (
    SELECT * FROM [nrx_con_migrations_history]
    WHERE [MigrationId] = N'20261213112932_CertificateAssetsStorage'
)
BEGIN
    INSERT INTO [nrx_con_migrations_history] ([MigrationId], [ProductVersion])
    VALUES (N'20261213112932_CertificateAssetsStorage', N'8.0.11');
END;
GO

COMMIT;
GO

