import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";

import {
  LayoutDashboard,
  Users,
  FileText,
  Award,
  Settings,
  UserCog,
  KeyRound,
  LogOut,
  ArrowLeft,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  FilePlus2,
  Layers,
  Settings2,
  Building2,
  FolderKanban,
  PenLine,
  List,
} from "lucide-react";

import logo from "../assets/logo.png";
import { useAdminAuth } from "./AdminAuthContext";
import { PERMISSIONS } from "./auth";

type MenuItem = {
  title: string;
  icon: typeof LayoutDashboard;
  path: string;
  permission?: string;
  superAdminOnly?: boolean;
  /** Sub-menu (the parent opens / closes it). A child is listed only if the admin has its permission. */
  children?: { title: string; icon: typeof LayoutDashboard; path: string; permission: string; end?: boolean }[];
};

/** Certificates is an expandable group: every entry is its own route and its own page. */
const certificateMenu: NonNullable<MenuItem["children"]> = [
  { title: "All Certificates", icon: List, path: "/admin/certificates", permission: PERMISSIONS.certificatesView, end: true },
  { title: "Generate Certificate", icon: FilePlus2, path: "/admin/certificates/generate", permission: PERMISSIONS.certificatesCreate },
  { title: "Bulk Generate", icon: Layers, path: "/admin/certificates/bulk", permission: PERMISSIONS.certificatesView },
  { title: "Certificate Settings", icon: Settings2, path: "/admin/certificates/settings", permission: PERMISSIONS.certificatesSettings },
  { title: "Company Logos", icon: Building2, path: "/admin/certificates/logos", permission: PERMISSIONS.certificatesLogos },
  { title: "Projects", icon: FolderKanban, path: "/admin/certificates/projects", permission: PERMISSIONS.certificatesProjects },
  { title: "Authorized Signatories", icon: PenLine, path: "/admin/certificates/signatories", permission: PERMISSIONS.certificatesSignatories },
];

const menu: MenuItem[] = [
  { title: "Dashboard", icon: LayoutDashboard, path: "/admin/dashboard" },
  { title: "Contacts", icon: Users, path: "/admin/contacts", permission: PERMISSIONS.contactsView },
  { title: "Proposals", icon: FileText, path: "/admin/proposals", permission: PERMISSIONS.proposalsView },
  { title: "Certificates", icon: Award, path: "/admin/certificates", permission: PERMISSIONS.certificatesView, children: certificateMenu },
  { title: "Users", icon: UserCog, path: "/admin/users", superAdminOnly: true },
  { title: "Settings", icon: Settings, path: "/admin/settings", permission: PERMISSIONS.settingsEdit },
];

function Sidebar() {
  const navigate = useNavigate();
  const { can, isSuperAdmin } = useAdminAuth();

  // Only show the pages this user may open (the server enforces it as well).
  const visibleMenu = menu.filter((item) =>
    item.superAdminOnly ? isSuperAdmin : item.permission ? can(item.permission) : true
  );

  const { pathname } = useLocation();
  const inCertificates = pathname.startsWith("/admin/certificates");
  const [certOpen, setCertOpen] = useState(true);

  // Remembered choice wins; with no choice yet the rail starts collapsed on phones so the page has room.
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem("adminSidebarCollapsed");
    if (saved !== null) return saved === "true";
    return typeof window !== "undefined" && window.innerWidth < 768;
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      localStorage.setItem("adminSidebarCollapsed", String(!prev));
      return !prev;
    });
  };

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("rememberAdmin");
    navigate("/admin/login");
  };

  return (
    <motion.aside
      animate={{ width: collapsed ? 76 : 232 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="relative flex min-h-screen flex-none flex-col overflow-hidden bg-navy-950 text-white shadow-xl"
    >
      {/* Collapse toggle */}
      <button
        onClick={toggleCollapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute right-3 top-4 z-10 flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-white/50 transition hover:bg-white/10 hover:text-white"
      >
        {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
      </button>

      {/* Logo */}
      <div className="border-b border-white/10 p-4">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="NARAYANIX Connect" className="h-9 w-9 flex-none object-contain" />

          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden whitespace-nowrap"
              >
                <h1 className="text-sm font-extrabold leading-tight">NARAYANIX Admin</h1>
                <p className="text-[11px] text-white/40">Control Center</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {!collapsed && (
          <div className="mt-4 rounded-lg border border-gold-500/20 bg-gold-500/[0.06] px-3 py-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck size={14} className="flex-none text-gold-400" />
              <span className="text-xs font-semibold text-white/85">Secure Admin Access</span>
            </div>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {visibleMenu.map((item) => {
          const Icon = item.icon;

          if (item.children) {
            const children = item.children.filter((c) => can(c.permission));
            if (children.length === 0) return null;
            const open = certOpen || inCertificates;

            // Collapsed rail: the icon goes straight to the first page this admin may open.
            if (collapsed) {
              return (
                <NavLink
                  key={item.path}
                  to={children[0].path}
                  title={item.title}
                  className={`flex items-center justify-center rounded-lg px-2.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    inCertificates ? "bg-gold-500 text-navy-950" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Icon size={18} className="flex-none" />
                </NavLink>
              );
            }

            return (
              <div key={item.path}>
                <button
                  type="button"
                  onClick={() => setCertOpen((o) => !o)}
                  aria-expanded={open}
                  aria-controls="certificates-submenu"
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    inCertificates ? "bg-white/[0.08] text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Icon size={18} className="flex-none text-gold-400" />
                  <span className="flex-1 truncate text-left">{item.title}</span>
                  <ChevronDown size={15} className={`flex-none transition-transform ${open ? "rotate-180" : ""}`} />
                </button>

                {open && (
                  <div id="certificates-submenu" className="ml-2.5 mt-1 space-y-0.5 border-l border-white/10 pl-1.5">
                    {children.map((child) => {
                      const ChildIcon = child.icon;
                      return (
                        <NavLink
                          key={child.path}
                          to={child.path}
                          end={child.end}
                          title={child.title}
                          className={({ isActive }) =>
                            `flex items-center gap-2 rounded-md px-2 py-2 text-[13px] font-semibold transition ${
                              isActive ? "bg-gold-500 text-navy-950" : "text-white/60 hover:bg-white/[0.06] hover:text-white"
                            }`
                          }
                        >
                          <ChildIcon size={15} className="flex-none" />
                          <span className="truncate">{child.title}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          return (
            <NavLink
              key={item.path}
              to={item.path}
              title={collapsed ? item.title : undefined}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? "bg-gold-500 text-navy-950"
                    : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                } ${collapsed ? "justify-center" : ""}`
              }
            >
              <Icon size={18} className="flex-none" />

              {!collapsed && <span className="truncate">{item.title}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Section */}
      <div className="space-y-2 border-t border-white/10 p-3">
        <Link
          to="/"
          title={collapsed ? "Back to Website" : undefined}
          className={`flex items-center gap-2.5 rounded-lg border border-white/15 px-2.5 py-2.5 text-sm font-semibold text-white/85 transition hover:bg-white/[0.06] ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <ArrowLeft size={16} className="flex-none" />
          {!collapsed && <span>Back to Website</span>}
        </Link>

        <Link
          to="/admin/change-password"
          title={collapsed ? "Change Password" : undefined}
          className={`flex items-center gap-2.5 rounded-lg border border-white/15 px-2.5 py-2.5 text-sm font-semibold text-white/85 transition hover:bg-white/[0.06] ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <KeyRound size={16} className="flex-none" />
          {!collapsed && <span>Change Password</span>}
        </Link>

        <button
          onClick={handleLogout}
          title={collapsed ? "Logout" : undefined}
          className={`flex w-full items-center gap-2.5 rounded-lg bg-red-600/90 px-2.5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600 ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <LogOut size={16} className="flex-none" />
          {!collapsed && <span>Logout</span>}
        </button>

        {!collapsed && (
          <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-center">
            <div className="flex items-center justify-center gap-1.5">
              <ShieldCheck size={12} className="text-emerald-400" />
              <span className="text-[11px] font-semibold text-emerald-400">System Secure</span>
            </div>
            <p className="mt-1 text-[10px] leading-4 text-white/35">
              NARAYANIX Connect · Admin v2.0 · {__BUILD_ID__}
            </p>
          </div>
        )}
      </div>
    </motion.aside>
  );
}

export default Sidebar;