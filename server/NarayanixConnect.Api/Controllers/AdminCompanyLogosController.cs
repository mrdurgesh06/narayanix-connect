using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

public class LogoForm
{
    public string? Name { get; set; }
    public IFormFile? Image { get; set; }
    public string? ExistingKey { get; set; }
    public bool IsDefault { get; set; }
}

/// <summary>Company logo management. Images go to Azure Blob (company/); nothing is ever deleted, only archived.</summary>
[ApiController]
[Route("api/admin/certificates/logos")]
[Authorize]
[RequirePermission(PermissionCatalog.CertificatesLogos)]
public class AdminCompanyLogosController(AppDbContext db, CertificateAssets assets, AuditService audit,
    ILogger<AdminCompanyLogosController> logger) : ControllerBase
{
    private const long MaxRequest = 7 * 1024 * 1024;

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] string? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 12, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<CompanyLogo> q = db.CompanyLogos.AsNoTracking();
        q = status switch
        {
            "archived" => q.Where(x => x.IsArchived),
            "inactive" => q.Where(x => !x.IsArchived && !x.IsActive),
            "active" => q.Where(x => !x.IsArchived && x.IsActive),
            "all" => q,
            _ => q.Where(x => !x.IsArchived)
        };

        var term = (search ?? string.Empty).Trim();
        if (term.Length > 0) q = q.Where(x => x.Name.Contains(term));

        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.IsDefault).ThenBy(x => x.Name)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return Ok(new { success = true, data = new PagedResult<LogoDto>(rows.Select(x => x.ToDto()).ToList(), total, page, pageSize) });
    }

    [HttpPost]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Create([FromForm] LogoForm form, CancellationToken ct)
    {
        var name = InputValidator.Clean(form.Name);
        if (name.Length < 2) return BadRequest(new { success = false, message = "Company name is required." });
        if (name.Length > 150) return BadRequest(new { success = false, message = "Company name is too long (maximum 150 characters)." });
        if (await db.CompanyLogos.AnyAsync(x => !x.IsArchived && x.Name == name, ct))
            return Conflict(new { success = false, message = "A logo with this company name already exists." });

        var settings = await CertificateSettingsStore.GetAsync(db, ct);
        var (key, _, error) = await AssetImageHelper.ResolveAsync(assets, form.Image, form.ExistingKey, "company", name, settings.MaxImageMb, true, ct);
        if (key is null) return BadRequest(new { success = false, message = error });

        try
        {
            var hasDefault = await db.CompanyLogos.AnyAsync(x => x.IsDefault && !x.IsArchived && x.IsActive, ct);
            var logo = new CompanyLogo { Name = name, ImageKey = key, IsActive = true, CreatedByAdminId = User.AdminId(), UpdatedByAdminId = User.AdminId() };
            db.CompanyLogos.Add(logo);
            await audit.AddAsync(User, "Logo.Created", $"Company logo '{name}' added", details: new { name, key }, ct: ct);
            await db.SaveChangesAsync(ct);

            // The first logo ever added becomes the default automatically; otherwise only when asked.
            if (form.IsDefault || !hasDefault) await MakeDefaultAsync(logo, ct);
            return StatusCode(StatusCodes.Status201Created, new { success = true, message = "Company logo added.", data = logo.ToDto() });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Create company logo failed");
            return StatusCode(500, new { success = false, message = "Unable to save the company logo." });
        }
    }

    [HttpPut("{id:int}")]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Update(int id, [FromForm] LogoForm form, CancellationToken ct)
    {
        var logo = await db.CompanyLogos.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (logo is null) return NotFound(new { success = false, message = "Logo not found." });

        var name = InputValidator.Clean(form.Name);
        if (name.Length < 2) return BadRequest(new { success = false, message = "Company name is required." });
        if (name.Length > 150) return BadRequest(new { success = false, message = "Company name is too long (maximum 150 characters)." });
        if (await db.CompanyLogos.AnyAsync(x => x.Id != id && !x.IsArchived && x.Name == name, ct))
            return Conflict(new { success = false, message = "A logo with this company name already exists." });

        var oldKey = logo.ImageKey;
        if ((form.Image is { Length: > 0 }) || !string.IsNullOrWhiteSpace(form.ExistingKey))
        {
            var settings = await CertificateSettingsStore.GetAsync(db, ct);
            var (key, _, error) = await AssetImageHelper.ResolveAsync(assets, form.Image, form.ExistingKey, "company", name, settings.MaxImageMb, true, ct);
            if (key is null) return BadRequest(new { success = false, message = error });
            logo.ImageKey = key; // new versioned blob; the old blob stays, so issued certificates keep their logo
        }

        logo.Name = name;
        logo.UpdatedByAdminId = User.AdminId();
        await audit.AddAsync(User, "Logo.Updated", $"Company logo '{name}' updated" + (oldKey != logo.ImageKey ? " (image replaced)" : ""),
            details: new { name, oldKey, newKey = logo.ImageKey }, ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Company logo updated.", data = logo.ToDto() });
    }

    [HttpPost("{id:int}/default")]
    public async Task<IActionResult> SetDefault(int id, CancellationToken ct)
    {
        var logo = await db.CompanyLogos.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (logo is null) return NotFound(new { success = false, message = "Logo not found." });
        if (logo.IsArchived || !logo.IsActive) return Conflict(new { success = false, message = "Only an active logo can be the default." });

        await MakeDefaultAsync(logo, ct);
        await audit.AddAsync(User, "Logo.Default", $"'{logo.Name}' set as the default company logo", ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Default logo updated.", data = logo.ToDto() });
    }

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id, CancellationToken ct) => Change(id, "Logo.Activated", ct, (l, _) =>
        l.IsArchived ? "Restore the logo first." : Apply(() => l.IsActive = true));

    [HttpPost("{id:int}/deactivate")]
    public Task<IActionResult> Deactivate(int id, CancellationToken ct) => Change(id, "Logo.Deactivated", ct, (l, _) =>
        l.IsDefault ? "Set another logo as the default first." : Apply(() => l.IsActive = false));

    [HttpPost("{id:int}/archive")]
    public Task<IActionResult> Archive(int id, CancellationToken ct) => Change(id, "Logo.Archived", ct, (l, _) =>
        l.IsDefault ? "Set another logo as the default first." : Apply(() => { l.IsArchived = true; l.IsActive = false; }));

    [HttpPost("{id:int}/restore")]
    public Task<IActionResult> Restore(int id, CancellationToken ct) => Change(id, "Logo.Restored", ct, (l, _) =>
        Apply(() => { l.IsArchived = false; l.IsActive = true; }));

    private static string? Apply(Action a) { a(); return null; }

    private async Task<IActionResult> Change(int id, string action, CancellationToken ct, Func<CompanyLogo, CancellationToken, string?> change)
    {
        var logo = await db.CompanyLogos.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (logo is null) return NotFound(new { success = false, message = "Logo not found." });

        var problem = change(logo, ct);
        if (problem is not null) return Conflict(new { success = false, message = problem });

        logo.UpdatedByAdminId = User.AdminId();
        await audit.AddAsync(User, action, $"Company logo '{logo.Name}': {action.Split('.')[1].ToLowerInvariant()}", ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, data = logo.ToDto() });
    }

    /// <summary>Exactly one default (also enforced by a filtered unique index): clear the old one first, then set the new one.</summary>
    private Task MakeDefaultAsync(CompanyLogo target, CancellationToken ct) => db.InTransactionAsync(async () =>
    {
        var others = await db.CompanyLogos.Where(x => x.IsDefault && x.Id != target.Id).ToListAsync(ct);
        foreach (var o in others) o.IsDefault = false;
        await db.SaveChangesAsync(ct);
        target.IsDefault = true;
        await db.SaveChangesAsync(ct);
    }, ct);
}
