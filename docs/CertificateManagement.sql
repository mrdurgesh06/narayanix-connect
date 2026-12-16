-- NarayaniX Connect - certificate management (logos, projects, signatories, batches, settings, audit).
-- Equivalent of EF migration 20261213133000_CertificateManagement. IDEMPOTENT: safe to run more than once.
-- Never drops or recreates anything, never deletes rows. Back up the database first, then run it in SSMS / Azure Data Studio
-- against the SAME database the Render API uses.
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.nrx_con_certificate', N'U') IS NULL OR OBJECT_ID(N'dbo.nrx_con_migrations_history', N'U') IS NULL
    THROW 51000, 'Wrong database: nrx_con_certificate / nrx_con_migrations_history not found.', 1;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'CompanyLogo') IS NULL OR COL_LENGTH(N'dbo.nrx_con_certificate', N'Signature') IS NULL
    THROW 51001, 'Run docs/CertificateAssets.sql first (CompanyLogo / Signature columns are missing).', 1;

-- 1. New nullable columns on the existing certificate table ------------------------------------------------
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'BatchId') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [BatchId] int NULL;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'CompanyLogoId') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [CompanyLogoId] int NULL;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'CompanySeal') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [CompanySeal] nvarchar(240) NULL;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'ProjectId') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [ProjectId] int NULL;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'RegistrationNumber') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [RegistrationNumber] nvarchar(60) NULL;
IF COL_LENGTH(N'dbo.nrx_con_certificate', N'SignatoryId') IS NULL
    ALTER TABLE dbo.nrx_con_certificate ADD [SignatoryId] int NULL;

-- 2. New tables --------------------------------------------------------------------------------------------
IF OBJECT_ID(N'dbo.nrx_con_certificate_audit', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_certificate_audit (
        [Id] int NOT NULL IDENTITY(1,1),
        [CertificateRowId] int NULL,
        [CertificateCode] nvarchar(40) NULL,
        [Action] nvarchar(60) NOT NULL,
        [Summary] nvarchar(300) NOT NULL,
        [DetailsJson] nvarchar(max) NULL,
        [AdminId] int NULL,
        [AdminName] nvarchar(100) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_certificate_audit] PRIMARY KEY CLUSTERED ([Id])
    );
END;

IF OBJECT_ID(N'dbo.nrx_con_certificate_batch', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_certificate_batch (
        [Id] int NOT NULL IDENTITY(1,1),
        [BatchCode] nvarchar(40) NOT NULL,
        [RequestKey] nvarchar(64) NOT NULL,
        [FileName] nvarchar(200) NULL,
        [ProgramType] nvarchar(20) NOT NULL,
        [Status] nvarchar(30) NOT NULL,
        [TotalRows] int NOT NULL,
        [ValidRows] int NOT NULL,
        [InvalidRows] int NOT NULL,
        [SkippedRows] int NOT NULL,
        [CreatedCount] int NOT NULL,
        [CompanyLogoId] int NULL,
        [ProjectId] int NULL,
        [SignatoryId] int NULL,
        [SealKey] nvarchar(240) NULL,
        [ReportJson] nvarchar(max) NULL,
        [CreatedByAdminId] int NULL,
        [CompletedAt] datetime2 NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_certificate_batch] PRIMARY KEY CLUSTERED ([Id])
    );
END;

IF OBJECT_ID(N'dbo.nrx_con_certificate_setting', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_certificate_setting (
        [Id] int NOT NULL,
        [OrganizationName] nvarchar(150) NOT NULL,
        [WebsiteText] nvarchar(150) NOT NULL,
        [VerifyBaseUrl] nvarchar(300) NOT NULL,
        [WatermarkMode] nvarchar(20) NOT NULL,
        [DefaultProgramType] nvarchar(20) NOT NULL,
        [MaxImageMb] int NOT NULL,
        [UpdatedByAdminId] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_certificate_setting] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_nrx_con_certificate_setting_Singleton] CHECK ([Id] = 1)
    );
END;

IF OBJECT_ID(N'dbo.nrx_con_company_logo', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_company_logo (
        [Id] int NOT NULL IDENTITY(1,1),
        [Name] nvarchar(150) NOT NULL,
        [ImageKey] nvarchar(240) NOT NULL,
        [IsDefault] bit NOT NULL,
        [IsActive] bit NOT NULL,
        [IsArchived] bit NOT NULL,
        [CreatedByAdminId] int NULL,
        [UpdatedByAdminId] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_company_logo] PRIMARY KEY CLUSTERED ([Id])
    );
END;

IF OBJECT_ID(N'dbo.nrx_con_project', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_project (
        [Id] int NOT NULL IDENTITY(1,1),
        [Code] nvarchar(30) NOT NULL,
        [Name] nvarchar(150) NOT NULL,
        [Description] nvarchar(200) NULL,
        [LogoKey] nvarchar(240) NULL,
        [TechStack] nvarchar(300) NULL,
        [DefaultDomain] nvarchar(150) NULL,
        [IsActive] bit NOT NULL,
        [IsArchived] bit NOT NULL,
        [CreatedByAdminId] int NULL,
        [UpdatedByAdminId] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_project] PRIMARY KEY CLUSTERED ([Id])
    );
END;

IF OBJECT_ID(N'dbo.nrx_con_signatory', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.nrx_con_signatory (
        [Id] int NOT NULL IDENTITY(1,1),
        [FullName] nvarchar(100) NOT NULL,
        [Designation] nvarchar(100) NOT NULL,
        [SignatureKey] nvarchar(240) NOT NULL,
        [SealKey] nvarchar(240) NULL,
        [IsDefault] bit NOT NULL,
        [IsActive] bit NOT NULL,
        [IsArchived] bit NOT NULL,
        [CreatedByAdminId] int NULL,
        [UpdatedByAdminId] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_nrx_con_signatory] PRIMARY KEY CLUSTERED ([Id])
    );
END;

-- 3. Indexes -----------------------------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_certificate_BatchId' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_certificate_BatchId] ON dbo.nrx_con_certificate ([BatchId]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_certificate_audit_CertificateRowId' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate_audit'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_certificate_audit_CertificateRowId] ON dbo.nrx_con_certificate_audit ([CertificateRowId]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_certificate_audit_CreatedAt' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate_audit'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_certificate_audit_CreatedAt] ON dbo.nrx_con_certificate_audit ([CreatedAt]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_nrx_con_certificate_batch_BatchCode' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate_batch'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_nrx_con_certificate_batch_BatchCode] ON dbo.nrx_con_certificate_batch ([BatchCode]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_certificate_batch_CreatedAt' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate_batch'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_certificate_batch_CreatedAt] ON dbo.nrx_con_certificate_batch ([CreatedAt]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_nrx_con_certificate_batch_RequestKey' AND object_id = OBJECT_ID(N'dbo.nrx_con_certificate_batch'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_nrx_con_certificate_batch_RequestKey] ON dbo.nrx_con_certificate_batch ([RequestKey]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_nrx_con_company_logo_Default' AND object_id = OBJECT_ID(N'dbo.nrx_con_company_logo'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_nrx_con_company_logo_Default] ON dbo.nrx_con_company_logo ([IsDefault]) WHERE [IsDefault] = 1;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_company_logo_Name' AND object_id = OBJECT_ID(N'dbo.nrx_con_company_logo'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_company_logo_Name] ON dbo.nrx_con_company_logo ([Name]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_nrx_con_project_Code' AND object_id = OBJECT_ID(N'dbo.nrx_con_project'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_nrx_con_project_Code] ON dbo.nrx_con_project ([Code]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_project_Name' AND object_id = OBJECT_ID(N'dbo.nrx_con_project'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_project_Name] ON dbo.nrx_con_project ([Name]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_nrx_con_signatory_FullName' AND object_id = OBJECT_ID(N'dbo.nrx_con_signatory'))
    CREATE NONCLUSTERED INDEX [IX_nrx_con_signatory_FullName] ON dbo.nrx_con_signatory ([FullName]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UQ_nrx_con_signatory_Default' AND object_id = OBJECT_ID(N'dbo.nrx_con_signatory'))
    CREATE UNIQUE NONCLUSTERED INDEX [UQ_nrx_con_signatory_Default] ON dbo.nrx_con_signatory ([IsDefault]) WHERE [IsDefault] = 1;

-- 4. Register the EF migration (so `dotnet ef database update` later sees nothing pending) ------------------
IF NOT EXISTS (SELECT 1 FROM dbo.nrx_con_migrations_history WHERE MigrationId = N'20261213133000_CertificateManagement')
    INSERT dbo.nrx_con_migrations_history (MigrationId, ProductVersion) VALUES (N'20261213133000_CertificateManagement', N'8.0.11');

COMMIT;

-- Verification ---------------------------------------------------------------------------------------------------
SELECT DB_NAME() AS CurrentDatabase;
SELECT t.name AS TableName FROM sys.tables t WHERE t.name IN (N'nrx_con_certificate_audit', N'nrx_con_certificate_batch', N'nrx_con_certificate_setting', N'nrx_con_company_logo', N'nrx_con_project', N'nrx_con_signatory') ORDER BY t.name;
SELECT name AS NewCertificateColumn FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.nrx_con_certificate')
   AND name IN (N'BatchId', N'CompanyLogoId', N'CompanySeal', N'ProjectId', N'RegistrationNumber', N'SignatoryId') ORDER BY name;
SELECT MigrationId FROM dbo.nrx_con_migrations_history ORDER BY MigrationId;
