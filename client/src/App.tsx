import { lazy, Suspense } from "react";
import { SettingsProvider } from "./context/SettingsContext";
import { BrowserRouter, Routes, Route } from "react-router-dom";


// Public website (shared with the build-time prerender)
import { publicRoutes } from "./routes/publicRoutes";
import RouteSeo from "./components/RouteSeo";

// Admin
import RequireAccess from "./admin/RequireAccess";
import { PERMISSIONS } from "./admin/auth";
import ProtectedRoute from "./admin/ProtectedRoute";

// Admin pages are loaded only when an admin opens them, so visitors of the public website never download them.
const Login = lazy(() => import("./admin/Login"));
const Dashboard = lazy(() => import("./admin/Dashboard"));
const Contacts = lazy(() => import("./admin/Contacts"));
const Proposals = lazy(() => import("./admin/Proposals"));
const AllCertificates = lazy(() => import("./admin/certificates/AllCertificates"));
const GenerateCertificate = lazy(() => import("./admin/certificates/GenerateCertificate"));
const BulkGenerate = lazy(() => import("./admin/certificates/BulkGenerate"));
const CertificateSettings = lazy(() => import("./admin/certificates/CertificateSettings"));
const CompanyLogos = lazy(() => import("./admin/certificates/CompanyLogos"));
const Projects = lazy(() => import("./admin/certificates/Projects"));
const Signatories = lazy(() => import("./admin/certificates/Signatories"));
const Settings = lazy(() => import("./admin/Settings"));
const Users = lazy(() => import("./admin/Users"));
const ChangePassword = lazy(() => import("./admin/ChangePassword"));
const AdminLayout = lazy(() => import("./admin/AdminLayout"));

function App() {
  return (
    <BrowserRouter>

 <SettingsProvider>

      <RouteSeo />

      <Suspense fallback={<div className="min-h-screen bg-slate-50" aria-busy="true" />}>
      <Routes>

        {/* Public Website (+ certificate verification + real 404) */}

        {publicRoutes}

        {/* Admin Login */}

        <Route
          path="/admin/login"
          element={<Login />}
        />

        {/* Change password (also forced for new / reset accounts) */}

        <Route
          path="/admin/change-password"
          element={
            <ProtectedRoute>
              <ChangePassword />
            </ProtectedRoute>
          }
        />

        {/* Protected Admin */}

        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >

          <Route
            path="dashboard"
            element={<Dashboard />}
          />

          <Route
            path="contacts"
            element={
              <RequireAccess permission={PERMISSIONS.contactsView}>
                <Contacts />
              </RequireAccess>
            }
          />

          <Route
            path="proposals"
            element={
              <RequireAccess permission={PERMISSIONS.proposalsView}>
                <Proposals />
              </RequireAccess>
            }
          />

          {/* Certificates: every sidebar entry is its own page; the server enforces the same permissions on each API */}
          <Route path="certificates" element={<RequireAccess permission={PERMISSIONS.certificatesView}><AllCertificates /></RequireAccess>} />
          <Route path="certificates/generate" element={<RequireAccess permission={PERMISSIONS.certificatesCreate}><GenerateCertificate /></RequireAccess>} />
          <Route path="certificates/bulk" element={<RequireAccess permission={PERMISSIONS.certificatesView}><BulkGenerate /></RequireAccess>} />
          <Route path="certificates/settings" element={<RequireAccess permission={PERMISSIONS.certificatesSettings}><CertificateSettings /></RequireAccess>} />
          <Route path="certificates/logos" element={<RequireAccess permission={PERMISSIONS.certificatesLogos}><CompanyLogos /></RequireAccess>} />
          <Route path="certificates/projects" element={<RequireAccess permission={PERMISSIONS.certificatesProjects}><Projects /></RequireAccess>} />
          <Route path="certificates/signatories" element={<RequireAccess permission={PERMISSIONS.certificatesSignatories}><Signatories /></RequireAccess>} />

 <Route
    path="settings"
    element={
      <RequireAccess permission={PERMISSIONS.settingsEdit}>
        <Settings />
      </RequireAccess>
    }
  />

          <Route
            path="users"
            element={
              <RequireAccess superAdminOnly>
                <Users />
              </RequireAccess>
            }
          />

        </Route>

      </Routes>
      </Suspense>

        </SettingsProvider>


    </BrowserRouter>
  );
}

export default App;