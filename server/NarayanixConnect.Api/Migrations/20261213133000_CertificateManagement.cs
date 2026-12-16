using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NarayanixConnect.Api.Migrations
{
    /// <inheritdoc />
    public partial class CertificateManagement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "BatchId",
                table: "nrx_con_certificate",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "CompanyLogoId",
                table: "nrx_con_certificate",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CompanySeal",
                table: "nrx_con_certificate",
                type: "nvarchar(240)",
                maxLength: 240,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ProjectId",
                table: "nrx_con_certificate",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RegistrationNumber",
                table: "nrx_con_certificate",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SignatoryId",
                table: "nrx_con_certificate",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "nrx_con_certificate_audit",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    CertificateRowId = table.Column<int>(type: "int", nullable: true),
                    CertificateCode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    Action = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Summary = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    DetailsJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AdminId = table.Column<int>(type: "int", nullable: true),
                    AdminName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_certificate_audit", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "nrx_con_certificate_batch",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    BatchCode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    RequestKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    FileName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ProgramType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    TotalRows = table.Column<int>(type: "int", nullable: false),
                    ValidRows = table.Column<int>(type: "int", nullable: false),
                    InvalidRows = table.Column<int>(type: "int", nullable: false),
                    SkippedRows = table.Column<int>(type: "int", nullable: false),
                    CreatedCount = table.Column<int>(type: "int", nullable: false),
                    CompanyLogoId = table.Column<int>(type: "int", nullable: true),
                    ProjectId = table.Column<int>(type: "int", nullable: true),
                    SignatoryId = table.Column<int>(type: "int", nullable: true),
                    SealKey = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: true),
                    ReportJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    CompletedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_certificate_batch", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "nrx_con_certificate_setting",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    OrganizationName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    WebsiteText = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    VerifyBaseUrl = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    WatermarkMode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    DefaultProgramType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    MaxImageMb = table.Column<int>(type: "int", nullable: false),
                    UpdatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_certificate_setting", x => x.Id);
                    table.CheckConstraint("CK_nrx_con_certificate_setting_Singleton", "[Id] = 1");
                });

            migrationBuilder.CreateTable(
                name: "nrx_con_company_logo",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    ImageKey = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsArchived = table.Column<bool>(type: "bit", nullable: false),
                    CreatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    UpdatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_company_logo", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "nrx_con_project",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Code = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    LogoKey = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: true),
                    TechStack = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    DefaultDomain = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsArchived = table.Column<bool>(type: "bit", nullable: false),
                    CreatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    UpdatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_project", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "nrx_con_signatory",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    FullName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Designation = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SignatureKey = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    SealKey = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: true),
                    IsDefault = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsArchived = table.Column<bool>(type: "bit", nullable: false),
                    CreatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    UpdatedByAdminId = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_nrx_con_signatory", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_certificate_BatchId",
                table: "nrx_con_certificate",
                column: "BatchId");

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_certificate_audit_CertificateRowId",
                table: "nrx_con_certificate_audit",
                column: "CertificateRowId");

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_certificate_audit_CreatedAt",
                table: "nrx_con_certificate_audit",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "UQ_nrx_con_certificate_batch_BatchCode",
                table: "nrx_con_certificate_batch",
                column: "BatchCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_certificate_batch_CreatedAt",
                table: "nrx_con_certificate_batch",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "UQ_nrx_con_certificate_batch_RequestKey",
                table: "nrx_con_certificate_batch",
                column: "RequestKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_nrx_con_company_logo_Default",
                table: "nrx_con_company_logo",
                column: "IsDefault",
                unique: true,
                filter: "[IsDefault] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_company_logo_Name",
                table: "nrx_con_company_logo",
                column: "Name");

            migrationBuilder.CreateIndex(
                name: "UQ_nrx_con_project_Code",
                table: "nrx_con_project",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_project_Name",
                table: "nrx_con_project",
                column: "Name");

            migrationBuilder.CreateIndex(
                name: "IX_nrx_con_signatory_FullName",
                table: "nrx_con_signatory",
                column: "FullName");

            migrationBuilder.CreateIndex(
                name: "UQ_nrx_con_signatory_Default",
                table: "nrx_con_signatory",
                column: "IsDefault",
                unique: true,
                filter: "[IsDefault] = 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "nrx_con_signatory");

            migrationBuilder.DropTable(
                name: "nrx_con_project");

            migrationBuilder.DropTable(
                name: "nrx_con_company_logo");

            migrationBuilder.DropTable(
                name: "nrx_con_certificate_setting");

            migrationBuilder.DropTable(
                name: "nrx_con_certificate_batch");

            migrationBuilder.DropTable(
                name: "nrx_con_certificate_audit");

            migrationBuilder.DropColumn(
                name: "SignatoryId",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "RegistrationNumber",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "ProjectId",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "CompanySeal",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "CompanyLogoId",
                table: "nrx_con_certificate");

            migrationBuilder.DropIndex(
                name: "IX_nrx_con_certificate_BatchId",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "BatchId",
                table: "nrx_con_certificate");
        }
    }
}
