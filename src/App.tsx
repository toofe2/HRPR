import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import PersonalInfo from './pages/PersonalInfo';
import Vacation from './pages/Vacation';
import Attendance from './pages/Attendance';
import AdminSettings from './pages/AdminSettings';
import AdminEmployees from './pages/admin/AdminEmployees';
import AdminLeave from './pages/admin/AdminLeave';
import AdminSystem from './pages/admin/AdminSystem';
import AdminAttendance from './pages/admin/AdminAttendance';
import LeaveReports from './pages/admin/LeaveReports';
import LeaveSettings from './pages/admin/LeaveSettings';
import EmployeeLeave from './pages/admin/EmployeeLeave';
import DepartmentsPositions from './pages/admin/DepartmentsPositions';
import AdminOfficeHolidays from './pages/admin/AdminOfficeHolidays';
import OfficeHolidays from './pages/OfficeHolidays';
import NotificationMonitoring from './pages/admin/NotificationMonitoring';
import RequestApproval from './pages/RequestApproval';
import Procurement from './pages/Procurement';
import TravelRequest from './pages/TravelRequest';
import BulkOperations from './pages/admin/BulkOperations';
import EmailNotificationService from './components/EmailNotificationService';
import ApprovalManagement from './pages/admin/ApprovalManagement';
import ApprovalSettings from './pages/admin/ApprovalSettings';
import Timesheet from './pages/Timesheet';
import Payroll from './pages/Payroll';
import SalaryAdvance from './pages/SalaryAdvance';
import ApprovalsInbox from './pages/ApprovalsInbox';


const PrivateRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuthStore();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }
  
  return user ? <>{children}</> : <Navigate to="/login" replace />;
};

const AdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAdmin } = useAuthStore();
  
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }
  
  return <>{children}</>;
};

function App() {
  const { initialize } = useAuthStore();

  React.useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <BrowserRouter>
      <EmailNotificationService>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={
            <PrivateRoute>
              <Dashboard />
            </PrivateRoute>
          } />
          <Route path="/personal-info" element={
            <PrivateRoute>
              <PersonalInfo />
            </PrivateRoute>
          } />
          <Route path="/vacation" element={
            <PrivateRoute>
              <Vacation />
            </PrivateRoute>
          } />
          <Route path="/attendance" element={
            <PrivateRoute>
              <Attendance />
            </PrivateRoute>
          } />
          <Route path="/office-holidays" element={
            <PrivateRoute>
              <OfficeHolidays />
            </PrivateRoute>
          } />
          <Route path="/request-approval" element={
            <PrivateRoute>
              <RequestApproval />
            </PrivateRoute>
          } />
          <Route path="/procurement" element={
            <PrivateRoute>
              <Procurement />
            </PrivateRoute>
          } />
          <Route path="/procurement/travel" element={
            <PrivateRoute>
              <TravelRequest />
            </PrivateRoute>
          } />
          <Route path="/admin/settings" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminSettings />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/employees" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminEmployees />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/leave" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminLeave />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route
  path="/approvals/inbox"
  element={
    <PrivateRoute>
      <ApprovalsInbox />
    </PrivateRoute>
  }
/>

          <Route path="/admin/leave/reports" element={
            <PrivateRoute>
              <AdminRoute>
                <LeaveReports />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/leave/settings" element={
            <PrivateRoute>
              <AdminRoute>
                <LeaveSettings />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/leave/employee-leave" element={
            <PrivateRoute>
              <AdminRoute>
                <EmployeeLeave />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/leave/bulk-operations" element={
            <PrivateRoute>
              <AdminRoute>
                <BulkOperations />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/system" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminSystem />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/attendance" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminAttendance />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/departments" element={
            <PrivateRoute>
              <AdminRoute>
                <DepartmentsPositions />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/office-holidays" element={
            <PrivateRoute>
              <AdminRoute>
                <AdminOfficeHolidays />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/notifications" element={
            <PrivateRoute>
              <AdminRoute>
                <NotificationMonitoring />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/approvals" element={
            <PrivateRoute>
              <AdminRoute>
                <ApprovalManagement />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/admin/approval-settings" element={
            <PrivateRoute>
              <AdminRoute>
                <ApprovalSettings />
              </AdminRoute>
            </PrivateRoute>
          } />
          <Route path="/timesheet" element={<Timesheet />} />
<Route path="/payroll" element={<Payroll />} />
<Route path="/salary-advance" element={<SalaryAdvance />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </EmailNotificationService>
    </BrowserRouter>
  );
}

export default App;