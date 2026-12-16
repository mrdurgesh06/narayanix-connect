using Azure.Storage.Blobs.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

/// <summary>Certificate settings, the dropdown "options" used by the generate forms, and storage health.</summary>
[ApiController]
[Route("api/admin/certificates")]
[Authorize]
public class AdminCertificateSettingsController(AppDbContext db, CertificateAssets assets, AuditService audit) : ControllerBase
{
    /// <summary>Everything the Generate / Bulk / Repair forms need in one call: active, non-archived masters only.</summary>
    [HttpGet("options")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> Options(CancellationToken ct)
    {
        var logos = await db.CompanyLogos.AsNoTracking().Where(x => x.IsActive && !x.IsArchived)
            .OrderByDescending(x => x.IsDefault).ThenBy(x => x.Name).ToListAsync(ct);
        var projects = await db.Projects.AsNoTracking().Where(x => x.IsActive && !x.IsArchived).OrderBy(x => x.Name).ToListAsync(ct);
        var sigs = await db.Signatories.AsNoTracking().Where(x => x.IsActive && !x.IsArchived)
            .OrderByDescending(x => x.IsDefault).ThenBy(x => x.FullName).ToListAsync(ct);
        var settings = await CertificateSettingsStore.GetAsync(db, ct);

        // Signature images are sensitive: only people who can issue / repair certificates (or manage signatories) see them.
        var canSeeSignatures = User.HasPermission(PermissionCatalog.CertificatesCreate) ||
                               User.HasPermission(PermissionCatalog.CertificatesEdit) ||
                               User.HasPermission(PermissionCatalog.CertificatesSignatories);

        var seals = sigs.Where(s => s.SealKey != null).GroupBy(s => s.SealKey!)
            .Select(g => new SealOption(g.Key, g.First().FullName + " - seal")).ToList();

        return Ok(new
        {
            success = true,
            data = new
            {
                logos = logos.Select(x => new { x.Id, x.Name, x.ImageKey, x.IsDefault }),
                projects = projects.Select(x => new { x.Id, x.Code, x.Name, x.Description, x.LogoKey, x.TechStack, x.DefaultDomain }),
                signatories = sigs.Select(x => new
                {
                    x.Id, x.FullName, x.Designation, x.IsDefault,
                    SignatureKey = canSeeSignatures ? x.SignatureKey : null,
                    SealKey = canSeeSignatures ? x.SealKey : null
                }),
                seals = canSeeSignatures ? seals : new List<SealOption>(),
                settings = settings.ToDto()
            }
        });
    }

    [HttpGet("settings")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> GetSettings(CancellationToken ct) =>
        Ok(new { success = true, data = (await CertificateSettingsStore.GetAsync(db, ct)).ToDto() });

    [HttpPut("settings")]
    [RequirePermission(PermissionCatalog.CertificatesSettings)]
    public async Task<IActionResult> SaveSettings([FromBody] SettingsDto? body, CancellationToken ct)
    {
        if (body is null) return BadRequest(new { success = false, message = "No data received." });

        var org = InputValidator.Clean(body.OrganizationName);
        var site = InputValidator.Clean(body.WebsiteText);
        var verify = InputValidator.Clean(body.VerifyBaseUrl).TrimEnd('/');
        var program = InputValidator.Clean(body.DefaultProgramType);

        if (org.Length < 2 || org.Length > 150) return BadRequest(new { success = false, message = "Organization name must be 2-150 characters." });
        if (site.Length > 150) return BadRequest(new { success = false, message = "Website text is too long (maximum 150 characters)." });
        if (!Uri.TryCreate(verify, UriKind.Absolute, out var uri) || verify.Length > 300 ||
            !(uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback)))
            return BadRequest(new { success = false, message = "Verification base URL must be a full https:// address, for example https://narayanixconnect.in/verify" });
        if (!WatermarkModes.IsValid(body.WatermarkMode)) return BadRequest(new { success = false, message = "Watermark must be project, company or none." });
        if (!CertificateTypes.IsValid(program)) return BadRequest(new { success = false, message = "Default program type must be Internship or Training." });
        if (body.MaxImageMb is < 1 or > 5) return BadRequest(new { success = false, message = "Maximum image size must be between 1 and 5 MB." });

        var row = await db.CertificateSettings.FirstOrDefaultAsync(s => s.Id == CertificateSetting.SingletonId, ct);
        if (row is null)
        {
            row = new CertificateSetting { Id = CertificateSetting.SingletonId };
            db.CertificateSettings.Add(row);
        }

        var before = row.ToDto();
        row.OrganizationName = org;
        row.WebsiteText = site;
        row.VerifyBaseUrl = verify;
        row.WatermarkMode = body.WatermarkMode;
        row.DefaultProgramType = program;
        row.MaxImageMb = body.MaxImageMb;
        row.UpdatedByAdminId = User.AdminId();

        await audit.AddAsync(User, "Settings.Updated", "Certificate settings updated", details: new { before, after = row.ToDto() }, ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Certificate settings saved.", data = row.ToDto() });
    }

    /// <summary>Is Azure reachable, and is the container private? Returns no credentials or connection details.</summary>
    [HttpGet("storage-status")]
    [RequirePermission(PermissionCatalog.CertificatesSettings)]
    public async Task<IActionResult> StorageStatus([FromQuery] bool write = false, CancellationToken ct = default)
    {
        Response.Headers.CacheControl = "private, no-store";
        if (!assets.Configured)
            return Ok(new { success = true, data = new { configured = false, container = assets.ContainerName, reachable = false, access = "unknown", writable = (bool?)null } });

        var reachable = false;
        var access = "unknown";
        bool? writable = null;
        string? problem = null;
        try
        {
            var props = (await assets.Store.GetPropertiesAsync(cancellationToken: ct)).Value;
            reachable = true;
            access = props.PublicAccess switch
            {
                null or PublicAccessType.None => "private",
                PublicAccessType.Blob => "public-blob",
                _ => "public-container"
            };
        }
        catch (Exception ex)
        {
            problem = ex is Azure.RequestFailedException r ? $"Azure returned {r.Status}" : "Cannot connect";
            // Container-level properties may be blocked for a restricted key; listing one blob is a second way to prove access.
            try
            {
                await foreach (var _ in assets.Store.GetBlobsAsync(prefix: "company/", cancellationToken: ct)) break;
                reachable = true;
            }
            catch (Exception) { reachable = false; }
        }

        if (write && reachable)
        {
            try
            {
                await assets.Store.GetBlobClient("certificates/_health/ping.txt").UploadAsync(BinaryData.FromString(DateTime.UtcNow.ToString("O")), overwrite: true, cancellationToken: ct);
                writable = true;
            }
            catch (Exception) { writable = false; }
        }

        return Ok(new { success = true, data = new { configured = true, container = assets.ContainerName, reachable, access, writable, problem } });
    }
}
