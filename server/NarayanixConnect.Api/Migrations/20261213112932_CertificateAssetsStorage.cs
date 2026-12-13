using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NarayanixConnect.Api.Migrations
{
    /// <inheritdoc />
    public partial class CertificateAssetsStorage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CompanyLogo",
                table: "nrx_con_certificate",
                type: "nvarchar(240)",
                maxLength: 240,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Signature",
                table: "nrx_con_certificate",
                type: "nvarchar(240)",
                maxLength: 240,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CompanyLogo",
                table: "nrx_con_certificate");

            migrationBuilder.DropColumn(
                name: "Signature",
                table: "nrx_con_certificate");
        }
    }
}
