using System.Text.Json;
using Azure;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

public record AssetProfile(string Id, string Kind, string Name, string Detail, string Key, bool Active);

/// <summary>
/// LEGACY: the old "Manage setup" panel stored its profiles in the Azure blob setup/profiles.json. That file is left untouched
/// (never deleted). Read-only here, plus a safe, repeatable import into the SQL master tables.
/// </summary>
[Authorize, ApiController, Route("api/admin/certificates/setup")]
public class CertificateSetupController(AppDbContext db, CertificateAssets assets, AuditService audit) : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private bool CanRead => User.HasPermission(PermissionCatalog.CertificatesCreate) ||
                            User.HasPermission(PermissionCatalog.CertificatesEdit) ||
                            User.HasPermission(PermissionCatalog.CertificatesSettings);

    private async Task<List<AssetProfile>> ReadProfiles(CancellationToken ct)
    {
        try
        {
            var data = (await assets.Store.GetBlobClient("setup/profiles.json").DownloadContentAsync(ct)).Value;
            return JsonSerializer.Deserialize<List<AssetProfile>>(data.Content.ToMemory().Span, Json) ?? [];
        }
        catch (RequestFailedException ex) when (ex.ErrorCode == "BlobNotFound") { return []; }
    }

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!CanRead) return Forbid();
        Response.Headers.CacheControl = "private, no-store";
        if (!assets.Configured) return Ok(new { items = Array.Empty<AssetProfile>(), version = "", legacy = true });
        try { return Ok(new { items = await ReadProfiles(ct), version = "", legacy = true }); }
        catch (Exception) { return StatusCode(503, new { message = "Cannot read the saved profiles. Check the Azure container and read access." }); }
    }

    /// <summary>The old save endpoint is retired: master data now lives in SQL and is managed on its own pages.</summary>
    [HttpPost]
    public IActionResult Retired() => StatusCode(StatusCodes.Status410Gone, new
    {
        success = false,
        message = "Certificate setup moved to Certificates > Company Logos / Projects / Authorized Signatories. Reload the admin panel to get the new screens."
    });

    /// <summary>
    /// Copies the profiles from setup/profiles.json into the SQL tables. Dry run by default (nothing is written until dryRun=false).
    /// Safe to repeat: anything already imported (same image key or same name) is skipped. profiles.json itself is never modified.
    /// </summary>
    [HttpPost("import")]
    [RequirePermission(PermissionCatalog.CertificatesSettings)]
    public async Task<IActionResult> Import([FromQuery] bool dryRun = true, CancellationToken ct = default)
    {
        if (!assets.Configured) return StatusCode(503, new { success = false, message = "Azure Blob storage is not configured." });

        List<AssetProfile> profiles;
        try { profiles = await ReadProfiles(ct); }
        catch (Exception) { return StatusCode(503, new { success = false, message = "Cannot read setup/profiles.json from Azure." }); }

        var imported = new List<object>();
        var skipped = new List<object>();
        var codes = new HashSet<string>(await db.Projects.Select(p => p.Code).ToListAsync(ct), StringComparer.OrdinalIgnoreCase);
        var adminId = User.AdminId();

        foreach (var p in profiles)
        {
            var name = InputValidator.Clean(p.Name);
            var kind = p.Kind;
            if (!CertificateAssets.Valid(p.Key, kind) || name.Length is 0 or > 150)
            {
                skipped.Add(new { kind, name, reason = "Invalid name or image path" });
                continue;
            }

            if (kind == "company")
            {
                if (await db.CompanyLogos.AnyAsync(x => x.ImageKey == p.Key || (!x.IsArchived && x.Name == name), ct))
                { skipped.Add(new { kind, name, reason = "Already imported" }); continue; }
                imported.Add(new { kind, name, key = p.Key, active = p.Active });
                if (!dryRun) db.CompanyLogos.Add(new CompanyLogo { Name = name, ImageKey = p.Key, IsActive = p.Active, IsArchived = !p.Active, CreatedByAdminId = adminId });
            }
            else if (kind == "project")
            {
                if (await db.Projects.AnyAsync(x => x.LogoKey == p.Key || (!x.IsArchived && x.Name == name), ct))
                { skipped.Add(new { kind, name, reason = "Already imported" }); continue; }

                var baseCode = CertificateRules.ProjectCodeFrom(name);
                var code = baseCode;
                for (var n = 2; codes.Contains(code) && n < 100; n++)
                {
                    var suffix = "-" + n;
                    code = baseCode[..Math.Min(baseCode.Length, 30 - suffix.Length)] + suffix;
                }
                codes.Add(code);

                var detail = InputValidator.Clean(p.Detail);
                imported.Add(new { kind, name, key = p.Key, active = p.Active, code });
                if (!dryRun) db.Projects.Add(new Project
                {
                    Code = code, Name = name, Description = detail.Length == 0 || detail.Length > 200 ? null : detail,
                    LogoKey = p.Key, IsActive = p.Active, IsArchived = !p.Active, CreatedByAdminId = adminId
                });
            }
            else if (kind == "signature")
            {
                var designation = InputValidator.Clean(p.Detail);
                if (designation.Length == 0) designation = "Authorized Signatory";
                if (name.Length > 100 || designation.Length > 100) { skipped.Add(new { kind, name, reason = "Name or designation too long" }); continue; }
                if (await db.Signatories.AnyAsync(x => x.SignatureKey == p.Key || (!x.IsArchived && x.FullName == name && x.Designation == designation), ct))
                { skipped.Add(new { kind, name, reason = "Already imported" }); continue; }
                imported.Add(new { kind, name, key = p.Key, active = p.Active, designation });
                if (!dryRun) db.Signatories.Add(new Signatory
                {
                    FullName = name, Designation = designation, SignatureKey = p.Key, IsActive = p.Active, IsArchived = !p.Active, CreatedByAdminId = adminId
                });
            }
            else skipped.Add(new { kind, name, reason = "Unknown kind" });
        }

        if (!dryRun && imported.Count > 0)
        {
            await audit.AddAsync(User, "Setup.Imported", $"Imported {imported.Count} saved profile(s) from setup/profiles.json", details: new { imported = imported.Count, skipped = skipped.Count }, ct: ct);
            await db.SaveChangesAsync(ct);
        }

        return Ok(new { success = true, dryRun, found = profiles.Count, imported, skipped });
    }
}
