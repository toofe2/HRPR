import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, 
  Clock, 
  MapPin, 
  AlertCircle, 
  CheckCircle2,
  Info,
  MapPinOff
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { supabase } from '../lib/supabase';
import { getDistance } from 'geolib';

interface AttendanceRecord {
  id: string;
  check_in_time: string | null;
  check_out_time: string | null;
  status: string;
  check_in_latitude: number | null;
  check_in_longitude: number | null;
}

interface AttendanceZone {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius: number;
}

export default function Attendance() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [currentRecord, setCurrentRecord] = useState<AttendanceRecord | null>(null);
  const [zones, setZones] = useState<AttendanceZone[]>([]);
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    fetchAttendanceZones();
    fetchTodayRecord();
    fetchAttendanceHistory();
    return () => clearInterval(timer);
  }, []);

  const fetchAttendanceZones = async () => {
    try {
      const { data, error } = await supabase
        .from('attendance_zones')
        .select('*')
        .eq('is_active', true);

      if (error) throw error;
      setZones(data || []);
    } catch (error: any) {
      console.error('Error fetching zones:', error);
      setError(error.message);
    }
  };

  const fetchTodayRecord = async () => {
    if (!user) return;

    try {
      const today = new Date().toISOString().split('T')[0];
      const tomorrow = new Date(new Date().setDate(new Date().getDate() + 1)).toISOString().split('T')[0];
      
      const { data, error } = await supabase
        .from('attendance_records')
        .select('*')
        .eq('employee_id', user.id)
        .gte('check_in_time', today)
        .lt('check_in_time', tomorrow)
        .order('check_in_time', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      setCurrentRecord(data);
    } catch (error: any) {
      console.error('Error fetching today\'s record:', error);
      setError(error.message);
    }
  };

  const fetchAttendanceHistory = async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('attendance_records')
        .select('*')
        .eq('employee_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      setAttendanceRecords(data || []);
    } catch (error: any) {
      console.error('Error fetching attendance history:', error);
      setError(error.message);
    }
  };

  const getUserLocation = async (): Promise<GeolocationPosition> => {
    setLocationError(null);

    if (!navigator.geolocation) {
      throw new Error('Geolocation is not supported by your browser');
    }

    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 0
        });
      });
      return position;
    } catch (error: any) {
      if (error.code === 1) {
        setLocationError('Location access denied. Please enable location access in your browser settings to check in.');
      } else if (error.code === 2) {
        setLocationError('Unable to determine your location. Please check your device\'s location settings.');
      } else if (error.code === 3) {
        setLocationError('Location request timed out. Please try again.');
      } else {
        setLocationError('An error occurred while getting your location.');
      }
      throw error;
    }
  };

  const isWithinZone = (latitude: number, longitude: number): boolean => {
    return zones.some(zone => {
      const distance = getDistance(
        { latitude, longitude },
        { latitude: zone.latitude, longitude: zone.longitude }
      );
      return distance <= zone.radius;
    });
  };

  const handleCheckIn = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    setLocationError(null);

    try {
      const position = await getUserLocation();
      const { latitude, longitude } = position.coords;
      setUserLocation({ latitude, longitude });

      const status = isWithinZone(latitude, longitude) ? 'inside_zone' : 'outside_zone';

      const { error } = await supabase
        .from('attendance_records')
        .insert([{
          employee_id: user.id,
          check_in_time: new Date().toISOString(),
          check_in_latitude: latitude,
          check_in_longitude: longitude,
          status
        }]);

      if (error) throw error;

      // Send email notification if check-in is outside zone
      if (status === 'outside_zone') {
        try {
          const { data: profileData } = await supabase
            .from('profiles')
            .select(`
              first_name,
              last_name,
              direct_manager_id,
              manager:profiles!direct_manager_id (
                email,
                first_name,
                last_name
              )
            `)
            .eq('id', user.id)
            .single();

          if (profileData?.manager?.email) {
            await supabase.functions.invoke('send-email', {
              body: {
                notificationType: 'attendance',
                data: {
                  employee_name: `${profileData.first_name} ${profileData.last_name}`,
                  manager_email: profileData.manager.email,
                  check_in_time: new Date().toLocaleString(),
                  location: 'Outside office zone'
                }
              }
            });
          }
        } catch (emailError) {
          console.error('Failed to send attendance notification:', emailError);
          // Don't fail the check-in if email fails
        }
      }

      setSuccess('Check-in recorded successfully');
      fetchTodayRecord();
      fetchAttendanceHistory();
    } catch (error: any) {
      console.error('Error recording check-in:', error);
      if (!locationError) {
        setError('Failed to record check-in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!user || !currentRecord) return;
    setLoading(true);
    setError(null);
    setSuccess(null);
    setLocationError(null);

    try {
      const position = await getUserLocation();
      const { latitude, longitude } = position.coords;
      setUserLocation({ latitude, longitude });

      const { error } = await supabase
        .from('attendance_records')
        .update({
          check_out_time: new Date().toISOString(),
          check_out_latitude: latitude,
          check_out_longitude: longitude
        })
        .eq('id', currentRecord.id);

      if (error) throw error;

      setSuccess('Check-out recorded successfully');
      fetchTodayRecord();
      fetchAttendanceHistory();
    } catch (error: any) {
      console.error('Error recording check-out:', error);
      if (!locationError) {
        setError('Failed to record check-out. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadgeColor = (status: string) => {
    switch (status) {
      case 'inside_zone':
        return 'bg-green-100 text-green-800';
      case 'outside_zone':
        return 'bg-yellow-100 text-yellow-800';
      case 'approved':
        return 'bg-blue-100 text-blue-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const formatTime = (date: string | null) => {
    if (!date) return '-';
    return new Date(date).toLocaleTimeString();
  };

  const formatDate = (date: string | null) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString();
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <button
          onClick={() => navigate('/')}
          className="flex items-center text-gray-600 hover:text-gray-900 mb-6"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Dashboard
        </button>

        <div className="bg-white shadow-lg rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-xl font-semibold text-gray-800">Attendance Tracking</h2>
          </div>

          <div className="p-6">
            {(error || success || locationError) && (
              <div className={`mb-6 p-4 rounded-md ${
                error || locationError ? 'bg-red-50' : 'bg-green-50'
              }`}>
                <div className="flex">
                  <div className="flex-shrink-0">
                    {error || locationError ? (
                      locationError ? (
                        <MapPinOff className="h-5 w-5 text-red-400" />
                      ) : (
                        <AlertCircle className="h-5 w-5 text-red-400" />
                      )
                    ) : (
                      <CheckCircle2 className="h-5 w-5 text-green-400" />
                    )}
                  </div>
                  <div className="ml-3">
                    <p className={`text-sm ${
                      error || locationError ? 'text-red-800' : 'text-green-800'
                    }`}>
                      {locationError || error || success}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mb-8 text-center">
              <Clock className="h-12 w-12 text-blue-500 mx-auto mb-4" />
              <p className="text-3xl font-bold text-gray-900">
                {currentTime.toLocaleTimeString()}
              </p>
              <p className="text-gray-500">
                {currentTime.toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </p>
            </div>

            {userLocation && (
              <div className="mb-6 p-4 bg-blue-50 rounded-lg">
                <div className="flex items-start">
                  <MapPin className="h-5 w-5 text-blue-500 mt-0.5" />
                  <div className="ml-3">
                    <p className="text-sm font-medium text-blue-800">
                      Current Location
                    </p>
                    <p className="mt-1 text-sm text-blue-600">
                      Latitude: {userLocation.latitude.toFixed(6)}, 
                      Longitude: {userLocation.longitude.toFixed(6)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-center space-x-4 mb-8">
              <button
                onClick={handleCheckIn}
                disabled={loading || !!currentRecord?.check_in_time}
                className="px-6 py-3 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processing...' : 'Check In'}
              </button>
              <button
                onClick={handleCheckOut}
                disabled={loading || !currentRecord?.check_in_time || !!currentRecord?.check_out_time}
                className="px-6 py-3 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processing...' : 'Check Out'}
              </button>
            </div>

            {currentRecord && (
              <div className="mb-8 p-4 border border-gray-200 rounded-lg">
                <h3 className="text-lg font-medium text-gray-900 mb-4">Today's Record</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <p className="text-sm text-gray-500">Check In</p>
                    <p className="text-lg font-medium text-gray-900">
                      {formatTime(currentRecord.check_in_time)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Check Out</p>
                    <p className="text-lg font-medium text-gray-900">
                      {formatTime(currentRecord.check_out_time)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Status</p>
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      getStatusBadgeColor(currentRecord.status)
                    }`}>
                      {currentRecord.status.replace('_', ' ').replace(/(^\w|\s\w)/g, m => m.toUpperCase())}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">Attendance History</h3>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead>
                    <tr>
                      <th className="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Date
                      </th>
                      <th className="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Check In
                      </th>
                      <th className="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Check Out
                      </th>
                      <th className="px-6 py-3 bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {attendanceRecords.map((record) => (
                      <tr key={record.id}>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatDate(record.check_in_time)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatTime(record.check_in_time)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {formatTime(record.check_out_time)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            getStatusBadgeColor(record.status)
                          }`}>
                            {record.status.replace('_', ' ').replace(/(^\w|\s\w)/g, m => m.toUpperCase())}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}