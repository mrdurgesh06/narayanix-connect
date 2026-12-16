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

public class ProjectForm
{
    public string? Name { get; set; }
    public string? Code { get; set; }
    public string? Description { get; set; }
    public string? TechStack { get; set; }
    public string? DefaultDomain { get; set; }
    public bool IsActive { get; set; } = true;
    public IFormFile? Image { get; set; }
    public string? ExistingKey { get; set; }
    public bool RemoveLogo { get; set; }
}

/// <summary>Project master data (SCORAM, Dialoo, ...). Archive / restore only: issued certificates keep their own snapshot.</summary>
[ApiController]
[Route("api/admin/certificates/projects")]
[Authorize]
[RequirePermission(PermissionCatalog.CertificatesProjects)]
public class AdminProjectsController(AppDbContext db, CertificateAssets assets, AuditService audit,
    ILogger<AdminProjectsController> logger) : ControllerBase
{
    private const long MaxRequest = 7 * 1024 * 1024;

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] string? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 12, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Project> q = db.Projects.AsNoTracking();
        q = status switch
        {
            "archived" => q.Where(x => x.IsArchived),
            "inactive" => q.Where(x => !x.IsArchived && !x.IsActive),
            "active" => q.Where(x => !x.IsArchived && x.IsActive),
            "all" => q,
            _ => q.Where(x => !x.IsArchived)
        };

        var term = (search ?? string.Empty).Trim();
        if (term.Length > 0)
            q = q.Where(x => x.Name.Contains(term) || x.Code.Contains(term) || (x.TechStack != null && x.TechStack.Contains(term)));

        var total = await q.CountAsync(ct);
        var rows = await q.OrderBy(x => x.Name).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Ok(new { success = true, data = new PagedResult<ProjectDto>(rows.Select(x => x.ToDto()).ToList(), total, page, pageSize) });
    }

    [HttpPost]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Create([FromForm] ProjectForm form, CancellationToken ct)
    {
        var project = new Project { CreatedByAdminId = User.AdminId() };
        var problem = await Fill(project, form, null, ct);
        if (problem is not null) return problem;

        try
        {
            db.Projects.Add(project);
            await audit.AddAsync(User, "Project.Created", $"Project '{project.Name}' ({project.Code}) added", details: new { project.Name, project.Code }, ct: ct);
            await db.SaveChangesAsync(ct);
            return StatusCode(StatusCodes.Status201Created, new { success = true, message = "Project added.", data = project.ToDto() });
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Conflict(new { success = false, message = "A project with this code already exists." });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Create project failed");
            return StatusCode(500, new { success = false, message = "Unable to save the project." });
        }
    }

    [HttpPut("{id:int}")]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Update(int id, [FromForm] ProjectForm form, CancellationToken ct)
    {
        var project = await db.Projects.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (project is null) return NotFound(new { success = false, message = "Project not found." });

        var problem = await Fill(project, form, id, ct);
        if (problem is not null) return problem;

        try
        {
            project.UpdatedByAdminId = User.AdminId();
            await audit.AddAsync(User, "Project.Updated", $"Project '{project.Name}' updated", details: new { project.Name, project.Code, project.LogoKey }, ct: ct);
            await db.SaveChangesAsync(ct);
            return Ok(new { success = true, message = "Project updated.", data = project.ToDto() });
        }
        catch (DbUpdateException ex) when (ex.IsUniqueViolation())
        {
            return Conflict(new { success = false, message = "A project with this code already exists." });
        }
    }

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id, CancellationToken ct) => Change(id, "Project.Activated", ct,
        p => p.IsArchived ? "Restore the project first." : Apply(() => p.IsActive = true));

    [HttpPost("{id:int}/deactivate")]
    public Task<IActionResult> Deactivate(int id, CancellationToken ct) => Change(id, "Project.Deactivated", ct,
        p => Apply(() => p.IsActive = false));

    [HttpPost("{id:int}/archive")]
    public Task<IActionResult> Archive(int id, CancellationToken ct) => Change(id, "Project.Archived", ct,
        p => Apply(() => { p.IsArchived = true; p.IsActive = false; }));

    [HttpPost("{id:int}/restore")]
    public Task<IActionResult> Restore(int id, CancellationToken ct) => Change(id, "Project.Restored", ct,
        p => Apply(() => { p.IsArchived = false; p.IsActive = true; }));

    private static string? Apply(Action a) { a(); return null; }

    private async Task<IActionResult> Change(int id, string action, CancellationToken ct, Func<Project, string?> change)
    {
        var project = await db.Projects.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (project is null) return NotFound(new { success = false, message = "Project not found." });
        var problem = change(project);
        if (problem is not null) return Conflict(new { success = false, message = problem });

        project.UpdatedByAdminId = User.AdminId();
        await audit.AddAsync(User, action, $"Project '{project.Name}': {action.Split('.')[1].ToLowerInvariant()}", ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, data = project.ToDto() });
    }

    /// <summary>Validates the form and copies it onto the entity. Returns an error response or null.</summary>
    private async Task<IActionResult?> Fill(Project project, ProjectForm form, int? ignoreId, CancellationToken ct)
    {
        var name = InputValidator.Clean(form.Name);
        var description = InputValidator.Clean(form.Description);
        var tech = InputValidator.Clean(form.TechStack);
        var domain = InputValidator.Clean(form.DefaultDomain);
        var code = InputValidator.Clean(form.Code).ToUpperInvariant();

        if (name.Length < 2) return BadRequest(new { success = false, message = "Project name is required." });
        var tooLong = InputValidator.FirstTooLong(("Project name", name, 150), ("Description", description, 200),
            ("Technology stack", tech, 300), ("Default domain", domain, 150));
        if (tooLong is not null) return BadRequest(new { success = false, message = tooLong });

        if (await db.Projects.AnyAsync(x => x.Id != (ignoreId ?? 0) && !x.IsArchived && x.Name == name, ct))
            return Conflict(new { success = false, message = "A project with this name already exists." });

        if (code.Length == 0)
        {
            if (ignoreId is not null) code = project.Code; // editing: the code never changes silently
            else
            {
                var baseCode = CertificateRules.ProjectCodeFrom(name);
                code = baseCode;
                for (var n = 2; await db.Projects.AnyAsync(x => x.Code == code, ct) && n < 100; n++)
                {
                    var suffix = "-" + n;
                    code = baseCode[..Math.Min(baseCode.Length, 30 - suffix.Length)] + suffix;
                }
            }
        }
        else if (!CertificateRules.ProjectCodePattern.IsMatch(code))
        {
            return BadRequest(new { success = false, message = "Project code may contain only A-Z, 0-9 and '-' (2-30 characters)." });
        }

        if (await db.Projects.AnyAsync(x => x.Id != (ignoreId ?? 0) && x.Code == code, ct))
            return Conflict(new { success = false, message = $"The project code '{code}' is already used." });

        if (form.Image is { Length: > 0 } || !string.IsNullOrWhiteSpace(form.ExistingKey))
        {
            var settings = await CertificateSettingsStore.GetAsync(db, ct);
            var (key, _, error) = await AssetImageHelper.ResolveAsync(assets, form.Image, form.ExistingKey, "project", name, settings.MaxImageMb, true, ct);
            if (key is null) return BadRequest(new { success = false, message = error });
            project.LogoKey = key;
        }
        else if (form.RemoveLogo) project.LogoKey = null;

        project.Name = name;
        project.Code = code;
        project.Description = description.Length == 0 ? null : description;
        project.TechStack = tech.Length == 0 ? null : tech;
        project.DefaultDomain = domain.Length == 0 ? null : domain;
        project.IsActive = ignoreId is null ? form.IsActive : (project.IsArchived ? false : form.IsActive);
        return null;
    }
}
