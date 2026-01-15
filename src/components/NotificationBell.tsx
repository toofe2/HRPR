import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Bell, 
  Clock, 
  MapPin, 
  Plane, 
  DollarSign,
  Loader2,
  Calendar,
  CheckCircle2,
  XCircle,
  User,
  Briefcase,
  Mail,
  AlertCircle
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../store/authStore';

interface Employee {
  first_name: string;
  last_name: string;
}

interface LeaveRequest {
  id: string;
  employee: Employee;
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  status: string;
  manager_approval_status: string;
  created_at: string;
}

interface AttendanceRecord {
  id: string;
  employee: Employee;
  employee_id: string;
  check_in_time: string;
  status: string;
}

interface Project {
  code: string;
  name: string;
}

interface TravelRequest {
  id: string;
  employee: Employee;
  employee_id: string;
  from_location: string;
  to_location: string;
  departure_date: string;
  return_date: string;
  fixed_cost: number;
  external_cost: number;
  manager_approval_status: string;
  status: string;
  project: Project | null;
  created_at: string;
}

interface DocumentRequest {
  id: string;
  employee: Employee;
  employee_id: string;
  title: string;
  deadline: string;
  status: string;
  created_at: string;
}

interface NotificationState {
  pendingRequests: LeaveRequest[];
  pendingAttendance: AttendanceRecord[];
  pendingTravelRequests: TravelRequest[];
  pendingDocuments: DocumentRequest[];
  lastUpdated: number;
}

interface NotificationRead {
  user_id: string;
  notification_type: 'leave' | 'attendance' | 'travel' | 'document';
  notification_id: string;
}

interface EmailLog {
  id: string;
  recipient: string;
  subject: string;
  status: 'pending' | 'sent' | 'failed';
  error?: string;
  created_at: string;
}

const debounce = (func: (...args: any[]) => void, wait: number) => {
  let timeout: NodeJS.Timeout;
  return (...args: any[]) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
};

export default function NotificationBell() {
  const [notificationState, setNotificationState] = useState<NotificationState>(() => {
    const saved = localStorage.getItem('notificationState');
    return saved ? JSON.parse(saved) : {
      pendingRequests: [],
      pendingAttendance: [],
      pendingTravelRequests: [],
      pendingDocuments: [],
      lastUpdated: 0
    };
  });
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isFinanceManager, setIsFinanceManager] = useState(false);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [showEmailLogs, setShowEmailLogs] = useState(false);
  const [isMobileView, setIsMobileView] = useState(window.innerWidth < 768);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<NodeJS.Timeout | null>(null);
  const navigate = useNavigate();
  const { user, isAdmin } = useAuthStore();

  const sendPushNotification = useCallback((title: string, body: string) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/vite.svg',
        silent: false
      });
      const audio = new Audio('/notification.mp3');
      audio.play().catch(() => {});
    }
  }, []);

  const sendEmailNotification = async (
    type: 'leave' | 'attendance' | 'travel' | 'document',
    data: any
  ) => {
    try {
      const response = await fetch('http://localhost:3001/send-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          notificationType: type,
          data,
        }),
      });
      if (!response.ok) throw new Error('Failed to send email');
    } catch (error) {
      console.error('Error sending email notification:', error);
    }
  };

  const markNotificationAsRead = async (
    notificationType: 'leave' | 'attendance' | 'travel' | 'document', 
    notificationId: string
  ) => {
    if (!user) return;
    
    try {
      const { error } = await supabase
        .from('notification_reads')
        .upsert({
          user_id: user.id,
          notification_type: notificationType,
          notification_id: notificationId
        });
      
      if (error) throw error;
      
      await fetchPendingRequests();
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const fetchPendingRequests = useCallback(async () => {
    if (!user) return;
    
    setIsLoading(true);
    try {
      const { data: readData, error: readError } = await supabase
        .from('notification_reads')
        .select('notification_type, notification_id')
        .eq('user_id', user.id);
      
      if (readError) throw readError;

      const readIds = {
        leave: readData?.filter(r => r.notification_type === 'leave').map(r => r.notification_id) || [],
        attendance: readData?.filter(r => r.notification_type === 'attendance').map(r => r.notification_id) || [],
        travel: readData?.filter(r => r.notification_type === 'travel').map(r => r.notification_id) || [],
        document: readData?.filter(r => r.notification_type === 'document').map(r => r.notification_id) || []
      };

      let leaveQuery = supabase
        .from('leave_requests')
        .select(`
          id,
          employee_id,
          leave_type,
          start_date,
          end_date,
          status,
          manager_approval_status,
          created_at,
          employee:profiles!leave_requests_employee_id_fkey (
            first_name,
            last_name
          )
        `)
        .eq('status', 'pending')
        .not('id', 'in', `(${readIds.leave.join(',')})`);

      if (!isAdmin) {
        leaveQuery = leaveQuery.eq('manager_approval_status', 'pending');
      }

      const attendanceQuery = supabase
        .from('attendance_records')
        .select(`
          id,
          employee_id,
          check_in_time,
          status,
          employee:profiles!attendance_records_employee_id_fkey (
            first_name,
            last_name
          )
        `)
        .eq('status', 'outside_zone')
        .not('id', 'in', `(${readIds.attendance.join(',')})`);

      let travelQuery = supabase
        .from('travel_requests')
        .select(`
          id,
          employee_id,
          from_location,
          to_location,
          departure_date,
          return_date,
          fixed_cost,
          external_cost,
          manager_approval_status,
          status,
          created_at,
          project:projects(code, name),
          employee:profiles!travel_requests_employee_id_fkey (
            first_name,
            last_name
          )
        `)
        .not('id', 'in', `(${readIds.travel.join(',')})`);

      if (isFinanceManager) {
        travelQuery = travelQuery
          .eq('manager_approval_status', 'approved')
          .eq('status', 'pending');
      } else if (!isAdmin) {
        travelQuery = travelQuery
          .eq('manager_approval_status', 'pending')
          .eq('status', 'pending');
      } else {
        travelQuery = travelQuery.eq('status', 'pending');
      }

      let documentQuery = supabase
        .from('document_requests')
        .select(`
          id,
          employee_id,
          title,
          deadline,
          status,
          created_at,
          employee:profiles!document_requests_employee_id_fkey (
            first_name,
            last_name
          )
        `)
        .eq('status', 'pending')
        .not('id', 'in', `(${readIds.document.join(',')})`);

      const [
        { data: leaveData, error: leaveError },
        { data: attendanceData, error: attendanceError },
        { data: travelData, error: travelError },
        { data: documentData, error: documentError }
      ] = await Promise.all([
        leaveQuery,
        attendanceQuery,
        travelQuery,
        documentQuery
      ]);

      if (leaveError) throw leaveError;
      if (attendanceError) throw attendanceError;
      if (travelError) throw travelError;
      if (documentError) throw documentError;

      setNotificationState(prev => ({
        ...prev,
        pendingRequests: leaveData || [],
        pendingAttendance: attendanceData || [],
        pendingTravelRequests: travelData || [],
        pendingDocuments: documentData || [],
        lastUpdated: Date.now()
      }));
    } catch (error) {
      console.error('Error fetching pending requests:', error);
      sendPushNotification(
        'Notification Error',
        'Failed to load pending requests. Please refresh.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [user, isAdmin, isFinanceManager, sendPushNotification]);

  const fetchEmailLogs = async () => {
    if (!user) return;
    
    try {
      const { data, error } = await supabase
        .from('email_logs')
        .select('*')
        .eq('recipient', user.email)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      setEmailLogs(data || []);
    } catch (error) {
      console.error('Error fetching email logs:', error);
    }
  };

  const debouncedFetch = useRef(debounce(fetchPendingRequests, 300)).current;

  // Auto-refresh notifications every 10 seconds
  useEffect(() => {
    if (user) {
      // Initial fetch
      debouncedFetch();
      
      // Set up auto-refresh interval
      const interval = setInterval(() => {
        debouncedFetch();
      }, 10000); // 10 seconds
      
      setAutoRefreshInterval(interval);
      
      return () => {
        if (interval) {
          clearInterval(interval);
        }
      };
    }
  }, [user, debouncedFetch]);

  useEffect(() => {
    if ('Notification' in window) {
      Notification.requestPermission();
    }
    
    const checkFinanceManager = async () => {
      if (!user) return;
      try {
        const { data, error } = await supabase
          .from('finance_managers')
          .select('user_id')
          .eq('user_id', user.id);
        if (error) throw error;
        setIsFinanceManager(data && data.length > 0);
      } catch (error) {
        console.error('Error checking finance manager status:', error);
      }
    };

    checkFinanceManager();
  }, [user]);

  // Clean up auto-refresh on unmount
  useEffect(() => {
    return () => {
      if (autoRefreshInterval) {
        clearInterval(autoRefreshInterval);
      }
    };
  }, [autoRefreshInterval]);

  useEffect(() => {
    debouncedFetch();

    const subscriptions = [
      supabase.channel('leave_requests_changes')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'leave_requests',
          filter: 'status=eq.pending'
        }, (payload) => {
          if (payload.eventType === 'INSERT') {
            const data = payload.new;
            sendPushNotification(
              'New Leave Request',
              `${data.employee?.first_name} ${data.employee?.last_name} has requested leave`
            );
            sendEmailNotification('leave', data);
          }
          debouncedFetch();
        })
        .subscribe(),

      supabase.channel('attendance_records_changes')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'attendance_records',
          filter: 'status=eq.outside_zone'
        }, (payload) => {
          if (payload.eventType === 'INSERT') {
            const data = payload.new;
            sendPushNotification(
              'Attendance Review Required',
              `${data.employee?.first_name} ${data.employee?.last_name} checked in outside office zone`
            );
            sendEmailNotification('attendance', data);
          }
          debouncedFetch();
        })
        .subscribe(),

      supabase.channel('travel_requests_changes')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'travel_requests'
        }, (payload) => {
          const data = payload.new;
          if (payload.eventType === 'INSERT') {
            sendPushNotification(
              'New Travel Request',
              `${data.employee?.first_name} ${data.employee?.last_name} has submitted a travel request`
            );
            sendEmailNotification('travel', data);
          } else if (payload.eventType === 'UPDATE') {
            if (isFinanceManager && data.manager_approval_status === 'approved' && data.status === 'pending') {
              sendPushNotification(
                'Travel Request Ready for Finance Review',
                `A travel request from ${data.employee?.first_name} ${data.employee?.last_name} needs finance approval`
              );
              sendEmailNotification('travel', data);
            }
          }
          debouncedFetch();
        })
        .subscribe(),

      supabase.channel('document_requests_changes')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'document_requests',
          filter: 'status=eq.pending'
        }, (payload) => {
          if (payload.eventType === 'INSERT') {
            const data = payload.new;
            sendPushNotification(
              'New Document Request',
              `${data.employee?.first_name} ${data.employee?.last_name} has a new document request`
            );
            sendEmailNotification('document', data);
          }
          debouncedFetch();
        })
        .subscribe()
    ];

    return () => subscriptions.forEach(sub => sub.unsubscribe());
  }, [user, isAdmin, isFinanceManager, debouncedFetch, sendPushNotification]);

  useEffect(() => {
    if (user) {
      fetchEmailLogs();

      const subscription = supabase
        .channel('email_logs_changes')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'email_logs',
          filter: `recipient=eq.${user.email}`
        }, () => {
          fetchEmailLogs();
        })
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }
  }, [user]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    localStorage.setItem('notificationState', JSON.stringify(notificationState));
  }, [notificationState]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileView(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const setAppHeight = () => {
      const doc = document.documentElement;
      doc.style.setProperty('--app-height', `${window.innerHeight}px`);
    };
    
    window.addEventListener('resize', setAppHeight);
    window.addEventListener('orientationchange', () => {
      setTimeout(setAppHeight, 100);
    });
    
    setAppHeight();
    return () => {
      window.removeEventListener('resize', setAppHeight);
      window.removeEventListener('orientationchange', setAppHeight);
    };
  }, []);

  const handleClick = () => {
    const total = totalNotifications;
    if (total === 0) return;
    setIsOpen(!isOpen);
  };

  const handleRequestClick = (
    type: 'leave' | 'attendance' | 'travel' | 'document',
    notificationId?: string
  ) => {
    setIsOpen(false);
    if (notificationId) {
      markNotificationAsRead(type, notificationId);
    }
    navigate(
      type === 'leave' ? '/vacation' : 
      type === 'attendance' ? '/admin/attendance' : 
      type === 'travel' ? '/travel' : 
      '/document-requests'
    );
  };

  const totalNotifications = 
    notificationState.pendingRequests.length + 
    notificationState.pendingAttendance.length + 
    notificationState.pendingTravelRequests.length +
    notificationState.pendingDocuments.length;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatTime = (date: string) => {
    return new Date(date).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  const getEmailStatusIcon = (status: string) => {
    switch (status) {
      case 'sent':
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'failed':
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return <Clock className="h-4 w-4 text-yellow-500" />;
    }
  };

  if (!user || (!isAdmin && !isFinanceManager && totalNotifications === 0)) {
    return null;
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={handleClick}
        className="relative p-2 text-gray-600 hover:text-gray-900 focus:outline-none"
        aria-label={`Notifications ${totalNotifications > 0 ? `(${totalNotifications} new)` : ''}`}
      >
        <Bell className={`h-6 w-6 ${totalNotifications > 0 ? 'animate-bounce' : ''}`} />
        {totalNotifications > 0 && (
          <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white transform translate-x-1/2 -translate-y-1/2 bg-red-600 rounded-full animate-pulse">
            {totalNotifications}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown">
          <div className="p-4 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white z-10">
            <h3 className="text-lg font-semibold text-gray-900 flex items-center">
              <Bell className="h-5 w-5 mr-2 text-gray-600" />
              Notifications
              {totalNotifications > 0 && (
                <span className="ml-2 px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">
                  {totalNotifications} new
                </span>
              )}
            </h3>
            <button
              onClick={() => setShowEmailLogs(!showEmailLogs)}
              className={`p-2 rounded-lg transition-colors ${
                showEmailLogs ? 'bg-blue-100 text-blue-600' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Show Email History"
            >
              <Mail className="h-5 w-5" />
            </button>
          </div>

          <div className="overflow-y-auto" style={{ 
            maxHeight: isMobileView ? 'calc(80vh - 60px)' : 'calc(100vh - 200px)'
          }}>
            {showEmailLogs ? (
              <div className="divide-y divide-gray-100">
                {emailLogs.length === 0 ? (
                  <div className="p-4 text-center text-gray-500">
                    No email history found
                  </div>
                ) : (
                  emailLogs.map(log => (
                    <div key={log.id} className="p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <p className="font-medium text-gray-900">{log.subject}</p>
                          <p className="text-sm text-gray-500 mt-1">
                            {new Date(log.created_at).toLocaleString()}
                          </p>
                        </div>
                        <div className="ml-4 flex items-center">
                          {getEmailStatusIcon(log.status)}
                          <span className={`ml-2 text-xs font-medium ${
                            log.status === 'sent' ? 'text-green-600' :
                            log.status === 'failed' ? 'text-red-600' :
                            'text-yellow-600'
                          }`}>
                            {log.status.charAt(0).toUpperCase() + log.status.slice(1)}
                          </span>
                        </div>
                      </div>
                      {log.error && (
                        <div className="mt-2 p-2 bg-red-50 rounded-md flex items-start">
                          <AlertCircle className="h-4 w-4 text-red-400 mt-0.5" />
                          <p className="ml-2 text-xs text-red-600">{log.error}</p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                {notificationState.pendingRequests.length > 0 && (
                  <div className="border-b border-gray-100">
                    <div className="px-4 py-2 bg-gray-50">
                      <h4 className="text-sm font-medium text-gray-700">Leave Requests</h4>
                    </div>
                    {notificationState.pendingRequests.map((request) => (
                      <div
                        key={request.id}
                        onClick={() => handleRequestClick('leave', request.id)}
                        className="p-4 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">
                              {request.employee.first_name} {request.employee.last_name}
                            </p>
                            <p className="text-sm text-gray-600 capitalize mt-1">
                              {request.leave_type} Leave
                            </p>
                            <div className="flex items-center text-sm text-gray-500 mt-1">
                              <Calendar className="h-4 w-4 mr-1" />
                              {formatDate(request.start_date)} - {formatDate(request.end_date)}
                            </div>
                          </div>
                          <span className="text-xs text-gray-500">
                            {formatTime(request.created_at)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {notificationState.pendingAttendance.length > 0 && (
                  <div className="border-b border-gray-100">
                    <div className="px-4 py-2 bg-gray-50">
                      <h4 className="text-sm font-medium text-gray-700">Attendance Records</h4>
                    </div>
                    {notificationState.pendingAttendance.map((record) => (
                      <div
                        key={record.id}
                        onClick={() => handleRequestClick('attendance', record.id)}
                        className="p-4 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">
                              {record.employee.first_name} {record.employee.last_name}
                            </p>
                            <div className="flex items-center text-sm text-gray-600 mt-1">
                              <Clock className="h-4 w-4 mr-1" />
                              {formatTime(record.check_in_time)}
                            </div>
                            <div className="flex items-center text-sm text-yellow-600 mt-1">
                              <MapPin className="h-4 w-4 mr-1" />
                              <span>Outside Office Zone</span>
                            </div>
                          </div>
                          <span className="text-xs text-gray-500">
                            {formatTime(record.check_in_time)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {notificationState.pendingTravelRequests.length > 0 && (
                  <div className="border-b border-gray-100">
                    <div className="px-4 py-2 bg-gray-50">
                      <h4 className="text-sm font-medium text-gray-700">
                        {isFinanceManager ? 'Travel Requests Pending Finance Approval' : 'Travel Requests'}
                      </h4>
                    </div>
                    {notificationState.pendingTravelRequests.map((request) => (
                      <div
                        key={request.id}
                        onClick={() => handleRequestClick('travel', request.id)}
                        className="p-4 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">
                              {request.employee.first_name} {request.employee.last_name}
                            </p>
                            <div className="flex items-center text-sm text-gray-600 mt-1">
                              <Plane className="h-4 w-4 mr-1" />
                              {request.from_location} → {request.to_location}
                            </div>
                            <div className="flex items-center text-sm text-gray-500 mt-1">
                              <Calendar className="h-4 w-4 mr-1" />
                              {formatDate(request.departure_date)} - {formatDate(request.return_date)}
                            </div>
                            {request.project && (
                              <div className="flex items-center text-sm text-gray-500 mt-1">
                                <Briefcase className="h-4 w-4 mr-1" />
                                {request.project.code} - {request.project.name}
                              </div>
                            )}
                            <div className="flex items-center text-sm text-gray-600 mt-1">
                              <DollarSign className="h-4 w-4 mr-1" />
                              {formatCurrency(request.fixed_cost + request.external_cost)}
                            </div>
                          </div>
                          <span className="text-xs text-gray-500">
                            {formatTime(request.created_at)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {notificationState.pendingDocuments.length > 0 && (
                  <div className="border-b border-gray-100">
                    <div className="px-4 py-2 bg-gray-50">
                      <h4 className="text-sm font-medium text-gray-700">Document Requests</h4>
                    </div>
                    {notificationState.pendingDocuments.map((request) => (
                      <div
                        key={request.id}
                        onClick={() => handleRequestClick('document', request.id)}
                        className="p-4 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-gray-900">
                              {request.employee.first_name} {request.employee.last_name}
                            </p>
                            <p className="text-sm text-gray-600 mt-1">
                              {request.title}
                            </p>
                            <div className="flex items-center text-sm text-gray-500 mt-1">
                              <Calendar className="h-4 w-4 mr-1" />
                              Due: {formatDate(request.deadline)}
                            </div>
                          </div>
                          <span className="text-xs text-gray-500">
                            {formatTime(request.created_at)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {totalNotifications > 0 && (
            <div className="p-4 bg-gray-50 sticky bottom-0 border-t border-gray-200">
              <button
                onClick={() => handleRequestClick(
                  notificationState.pendingDocuments.length > 0 ? 'document' :
                  notificationState.pendingTravelRequests.length > 0 ? 'travel' :
                  notificationState.pendingAttendance.length > 0 ? 'attendance' : 'leave'
                )}
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-blue-300 transition-colors"
                disabled={isLoading}
              >
                View All
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}