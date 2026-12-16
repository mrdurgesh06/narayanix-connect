import { SettingsProvider } from "./context/SettingsContext";
import { BrowserRouter, Routes, Route } from "react-router-dom";


// Layout
import MainLayout from "./layouts/MainLayout";

// Public Pages
import Home from "./pages/Home";
import About from "./pages/About";
import ServicesPage from "./pages/ServicesPage";
import IndustriesPage from "./pages/IndustriesPage";
import Contact from "./pages/Contact";
import Proposal from "./pages/Proposal";
import FAQ from "./pages/FAQ";
import VerifyCertificate from "./pages/VerifyCertificate";
import RouteSeo from "./components/RouteSeo";

// Admin
import Login from "./admin/Login";
import Dashboard from "./admin/Dashboard";
import Contacts from "./admin/Contacts";
import Proposals from "./admin/Proposals";
import AllCertificates from "./admin/certificates/AllCertificates";
import GenerateCertificate from "./admin/certificates/GenerateCertificate";
import BulkGenerate from "./admin/certificates/BulkGenerate";
import CertificateSettings from "./admin/certificates/CertificateSettings";
import CompanyLogos from "./admin/certificates/CompanyLogos";
import Projects from "./admin/certificates/Projects";
import Signatories from "./admin/certificates/Signatories";
import Settings from "./admin/Settings";
import Users from "./admin/Users";
import ChangePassword from "./admin/ChangePassword";
import RequireAccess from "./admin/RequireAccess";
import { PERMISSIONS } from "./admin/auth";
import AdminLayout from "./admin/AdminLayout";
import ProtectedRoute from "./admin/ProtectedRoute";

function App() {
  return (
    <BrowserRouter>

 <SettingsProvider>

      <RouteSeo />

      <Routes>

        {/* Public Website */}

        <Route element={<MainLayout />}>

          <Route path="/" element={<Home />} />

          <Route path="/about" element={<About />} />

          <Route
            path="/services"
            element={<ServicesPage />}
          />

          <Route
            path="/industries"
            element={<IndustriesPage />}
          />

          <Route
            path="/contact"
            element={<Contact />}
          />

          <Route
            path="/proposal"
            element={<Proposal />}
          />

          
          <Route
            path="/faq"
            element={<FAQ />}
          />

          {/* Certificate verification (the QR code on every certificate opens /verify/<ID>) */}
          <Route path="/verify" element={<VerifyCertificate />} />
          <Route path="/verify/:id" element={<VerifyCertificate />} />

        </Route>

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

        </SettingsProvider>


    </BrowserRouter>
  );
}

export default App;